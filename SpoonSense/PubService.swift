import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

struct Pub: Decodable, Identifiable, Sendable {
    struct Address: Decodable, Sendable {
        struct Location: Decodable, Sendable {
            let latitude: Double
            let longitude: Double
        }
        let town: String?
        let postcode: String?
        let line1: String?
        let location: Location?
    }
    let venueRef: Int
    let franchise: String
    let name: String
    let address: Address
    var id: String { "\(franchise)/venues/\(venueRef)" }
    var subtitle: String {
        [address.line1, address.town, address.postcode].compactMap { $0 }.joined(separator: ", ")
    }
}

struct Board: Sendable {
    let servings: [Serving]
    let incomplete: Bool
}

actor PubService {
    private struct Envelope<T: Decodable>: Decodable { let data: T }
    private struct Area: Decodable { let id: Int; let name: String }
    private struct Detail: Decodable { let salesAreas: [Area] }
    private struct Menu: Decodable {
        let id: String
        let name: String
        let isSpecials: Bool?
        let isHidden: Bool?
        let canOrder: Bool?
    }

    private var clientKey: String?
    private let site = "https://order.jdwetherspoon.com"
    private let api = "https://ca.jdw-apps.net/api/v0.1/"

    // The ordering site's public client configuration changes across releases.
    private func configuration() async throws -> String {
        if let clientKey { return clientKey }
        let (page, _) = try await URLSession.shared.data(from: URL(string: site)!)
        let html = String(decoding: page, as: UTF8.self)
        guard let asset = html.firstMatch(of: #/src="(\/assets\/index-[\w-]+\.js)"/#) else {
            throw URLError(.cannotParseResponse)
        }
        let (bundle, _) = try await URLSession.shared.data(from: URL(string: site + asset.1)!)
        let source = String(decoding: bundle, as: UTF8.self)
        guard let match = source.firstMatch(of: #/VITE_API_PROXY_KEY:"([^"]+)"/#) else {
            throw URLError(.cannotParseResponse)
        }
        let key = String(match.1)
        clientKey = key
        return key
    }

    private func fetch(_ path: String, retry: Bool = true) async throws -> Data {
        let key = try await configuration()
        var request = URLRequest(url: URL(string: api + path)!, cachePolicy: .reloadIgnoringLocalCacheData,
                                 timeoutInterval: 15)
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue("26.0.2", forHTTPHeaderField: "App-Version")
        request.setValue("en", forHTTPHeaderField: "Accept-Language")
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 401 && retry {
            clientKey = nil
            return try await fetch(path, retry: false)
        }
        guard status == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    private func decoded<T: Decodable>(_ path: String) async throws -> T {
        let data = try await fetch(path)
        return try JSONDecoder().decode(Envelope<T>.self, from: data).data
    }

    func pubs() async throws -> [Pub] {
        let pubs: [Pub] = try await decoded("venues")
        return pubs.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    func board(for pub: Pub) async throws -> Board {
        let venue: Detail = try await decoded(pub.id)
        var incomplete = false
        var results = [Serving]()
        for area in venue.salesAreas {
            try Task.checkCancellation()
            let path = "\(pub.id)/sales-areas/\(area.id)/menus"
            do {
                let menus: [Menu] = try await decoded(path + "?type=available")
                var available = menus.filter { $0.isHidden != true && $0.canOrder != false }
                // The ordering API moves core menus here when the kitchen closes.
                do {
                    let closed: [Menu] = try await decoded(path + "?type=unavailable")
                    let activeNames = Set(available.map { $0.name.lowercased() })
                    available += closed.filter {
                        let name = $0.name.lowercased()
                        return $0.isHidden != true && !activeNames.contains(name)
                            && ["food", "breakfast", "children’s menu", "children’s breakfast", "small plates"].contains(name)
                    }
                } catch { incomplete = true }
                await withTaskGroup(of: [Serving]?.self) { group in
                    for menu in available {
                        let id = menu.isSpecials == true ? "specials" : menu.id
                        group.addTask {
                            do {
                                let data = try await self.fetch(path + "/" + id)
                                try Task.checkCancellation()
                                return try MenuParser.parse(data, area: area.name, orderable: menu.canOrder != false)
                            } catch { return nil }
                        }
                    }
                    for await items in group {
                        if let items { results += items } else { incomplete = true }
                    }
                }
            } catch { incomplete = true }
        }
        try Task.checkCancellation()
        if incomplete && results.isEmpty { throw URLError(.badServerResponse) }
        return Board(servings: Serving.ranked(results), incomplete: incomplete)
    }
}

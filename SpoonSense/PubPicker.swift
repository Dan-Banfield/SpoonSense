import SwiftUI
import CoreLocation
import Combine

@MainActor
final class Locator: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    @Published var position: CLLocation?
    @Published var message: String?
    @Published var locating = false

    func locate() {
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyHundredMeters
        message = nil
        locating = true
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
        default:
            locating = false
            message = "Location is off. Search below or allow access in Settings."
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        if locating && manager.authorizationStatus != .notDetermined { locate() }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        position = locations.last
        locating = false
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        message = "Couldn’t get a location. Try again or search below."
        locating = false
    }
}

struct PubPicker: View {
    let pubs: [Pub]
    let selectedID: String
    let choose: (Pub) -> Void
    @StateObject private var locator = Locator()
    @State private var search = ""
    @State private var distances = [String: Double]()
    @State private var ordered = [Pub]()
    @Environment(\.dismiss) private var dismiss

    private var matches: [Pub] {
        let query = search.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: " ", with: "")
        let list = ordered.isEmpty ? pubs : ordered
        if query.isEmpty { return list }
        return list.filter {
            ($0.name + $0.subtitle).replacingOccurrences(of: " ", with: "").localizedStandardContains(query)
        }
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        search = ""
                        locator.locate()
                    } label: {
                        HStack {
                            Label("Find pubs near me", systemImage: "location.fill")
                            Spacer()
                            if locator.locating { ProgressView() }
                        }
                    }.disabled(locator.locating)
                } footer: {
                    if let message = locator.message { Text(message) }
                }
                Section(distances.isEmpty ? "Pubs A–Z" : "Nearest first") {
                    let results = matches
                    if results.isEmpty { Text("No matches. Try a town or postcode.").foregroundStyle(.secondary) }
                    ForEach(results) { pub in
                        Button { choose(pub) } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(pub.name).font(.headline)
                                    Text(pub.subtitle).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if let metres = distances[pub.id] {
                                    Text(Measurement(value: metres, unit: UnitLength.meters), format: .measurement(width: .abbreviated, usage: .road))
                                        .font(.caption.bold()).foregroundStyle(Color.honey)
                                }
                                if pub.id == selectedID { Image(systemName: "checkmark") }
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            }
            .navigationTitle("Pick your pub")
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Pub, town or postcode")
            .toolbar {
                if !selectedID.isEmpty { Button("Done") { dismiss() } }
            }
            .onChange(of: locator.position) { _, location in
                guard let location else { return }
                var map = [String: Double]()
                for pub in pubs {
                    if let point = pub.address.location {
                        map[pub.id] = location.distance(from: CLLocation(latitude: point.latitude, longitude: point.longitude))
                    }
                }
                distances = map
                ordered = pubs.sorted { map[$0.id, default: .infinity] < map[$1.id, default: .infinity] }
            }
        }
    }
}

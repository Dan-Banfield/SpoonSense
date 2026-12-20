import Foundation

enum SectionKind: String, CaseIterable, Sendable {
    case food = "Food"
    case alcohol = "Alcohol"
    var measure: String { self == .food ? "kcal" : "units" }
}

struct Serving: Identifiable, Sendable {
    let id: String
    let name: String
    let portion: String
    let price: Double
    let currency: String
    let amount: Double
    let kind: SectionKind
    var categories: Set<String>
    let source: String
    let abv: Double?
    let menuDescription: String

    var orderable = true

    var portionLabel: String { orderable ? portion : "\(portion) · Off hours" }

    var portionSummary: String {
        if let abv { return "\(portionLabel) · \(abv.formatted())% ABV" }
        return portionLabel
    }

    var score: Double { amount / price }

    static func ranked(_ items: [Serving]) -> [Serving] {
        var best: [String: Serving] = [:]
        for item in items {
            // Units scale with volume for servings of the same drink.
            let key = item.kind == .alcohol
                ? "drink-" + item.name.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
                : item.id
            guard let old = best[key] else {
                best[key] = item
                continue
            }
            var winner = (old.price, old.source) <= (item.price, item.source) ? old : item
            if old.orderable != item.orderable {
                winner = old.orderable ? old : item
            } else if item.kind == .alcohol && old.amount != item.amount {
                winner = old.amount > item.amount ? old : item
            }
            if old.price == item.price || item.kind == .alcohol {
                winner.categories.formUnion(old.categories)
                winner.categories.formUnion(item.categories)
            }
            best[key] = winner
        }
        return best.values.sorted {
            if $0.score != $1.score { return $0.score > $1.score }
            if $0.price != $1.price { return $0.price < $1.price }
            return $0.id < $1.id
        }
    }
}

enum MenuParser {
    typealias Object = [String: Any]

    static func parse(_ data: Data, area: String, orderable: Bool = true) throws -> [Serving] {
        guard let root = try JSONSerialization.jsonObject(with: data) as? Object,
              let menu = root["data"] as? Object,
              let categories = menu["categories"] as? [Object] else { throw URLError(.cannotParseResponse) }
        let active = orderable && menu["canOrder"] as? Bool != false
        let title = menu["name"] as? String ?? ""
        var results = [Serving]()
        for category in categories where category["hidden"] as? Bool != true {
            guard let section = category["name"] as? String else { continue }
            for group in category["itemGroups"] as? [Object] ?? [] {
                for item in group["items"] as? [Object] ?? [] {
                    results += servings(item, section: section, menu: title, area: area)
                }
            }
        }
        if !active {
            for index in results.indices { results[index].orderable = false }
        }
        return results
    }

    private static func servings(_ item: Object, section: String, menu: String, area: String) -> [Serving] {
        guard item["itemType"] as? String == "product",
              item["isOutOfStock"] as? Bool != true, item["showPrice"] as? Bool != false,
              let product = item["id"] as? NSNumber, let name = item["name"] as? String,
              let options = item["options"] as? Object, let portions = options["portion"] as? Object,
              let choices = portions["options"] as? [Object] else { return [] }
        let menuDescription = (item["description"] as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let description = menuDescription.lowercased()
        let abv = number(description, #"([0-9]+(?:\.[0-9]+)?)\s*%\s*abv"#)
        let alcohol = item["ageRestriction"] as? Int == 18 || abv != nil || description.contains(" units")
        let group = section.lowercased()
        if group.contains("includes a drink") || group.contains("alcohol free") || group.contains("0% cocktail") { return [] }
        if !alcohol {
            let snack = group.contains("snack") || group.contains("crisp")
            let drinks = ["drink", "real ale", "coffee", "cocktail", "disco"].contains { menu.lowercased().contains($0) }
            if !snack && (drinks || ["soft drink", "hot drink", "juice", "coffee", "charity", "donation"].contains(where: group.contains)) { return [] }
        }
        let kind: SectionKind = alcohol ? .alcohol : .food
        let tags = categories(kind, section: section, name: name)
        return choices.compactMap { choice -> Serving? in
            guard let value = choice["value"] as? Object, value["hidden"] as? Bool != true,
                  value["isOutOfStock"] as? Bool != true, let price = value["price"] as? Object,
                  let cost = price["value"] as? Double, cost > 0,
                  let currency = price["currency"] as? String else { return nil }
            let label = choice["label"] as? String ?? value["name"] as? String ?? "Standard"
            let size = label.lowercased()
            let primary = choices.count == 1 || choice["isDefault"] as? Bool == true || value["isDefault"] as? Bool == true
            let amount: Double?
            if alcohol {
                amount = units(size, description: description, abv: abv, primary: primary)
            } else {
                amount = value["calories"] as? Double ?? number(size, #"([0-9,]+)\s*kcal"#)
                    ?? (primary ? item["calories"] as? Double : nil)
            }
            guard let amount, amount > 0, amount.isFinite else { return nil }
            return Serving(id: "\(product)-\(size)", name: name, portion: label, price: cost,
                           currency: currency, amount: amount, kind: kind, categories: tags,
                           source: "\(area) · \(menu) · \(section)", abv: abv, menuDescription: menuDescription)
        }
    }

    private static func number(_ text: String, _ pattern: String) -> Double? {
        guard let range = text.range(of: pattern, options: .regularExpression) else { return nil }
        return Double(text[range].prefix { $0.isNumber || $0 == "." || $0 == "," }.filter { $0 != "," })
    }

    private static func units(_ size: String, description: String, abv: Double?, primary: Bool) -> Double? {
        let unitPattern = #"[0-9]+(?:\.[0-9]+)?\s*units?\b"#
        if let explicit = number(size, unitPattern) { return explicit }
        let stated = number(description, unitPattern)
        if size == "single" || size == "double" {
            guard let stated else { return nil }
            return size == "double" ? stated * 2 : stated
        }
        if let abv, abv > 0, abv <= 100 {
            if size == "two thirds pint" { return abv * 568 * 2 / 3000 }
            if size == "third pint" { return abv * 568 / 3000 }
            if size == "half" || size == "half pint" { return abv * 284 / 1000 }
            if size == "pint" || size == "pint glass" { return abv * 568 / 1000 }
            if size.first?.isNumber == true, let ml = number(size, #"[0-9]+\s*ml"#) { return ml * abv / 1000 }
            if primary, stated == nil, let ml = number(description, #"[0-9]+\s*ml"#) {
                return ml * abv / 1000
            }
        }
        return primary ? stated : nil
    }

    private static func categories(_ kind: SectionKind, section: String, name: String) -> Set<String> {
        let lower = section.lowercased()
        let groups: [(String, [String])] = kind == .food ? [
            ("Light bites", ["small plate", "light bite", "small meal", "lighter", "snack", "side", "crisp", "small bite"]),
            ("Desserts", ["dessert", "pudding", "sweet"]), ("Breakfast", ["breakfast"]),
            ("Burgers", ["burger"]), ("Pizza", ["pizza"]), ("Chicken", ["chicken"])
        ] : [
            ("Ciders", ["cider"]), ("Beers", ["beer", "lager", "stout", "ale", "craft"]),
            ("Cocktails", ["cocktail", "spritz"]), ("Wine", ["wine", "prosecco"]),
            ("Spirits", ["spirit", "vodka", "gin", "rum", "whisk", "tequila", "liqueur", "brandy", "shots"])
        ]
        var tags = Set<String>()
        if let match = groups.first(where: { $0.1.contains(where: lower.contains) }) {
            tags.insert(match.0)
        }
        if kind == .food && name.lowercased().contains("chicken") { tags.insert("Chicken") }
        let original = section.trimmingCharacters(in: .whitespacesAndNewlines)
        if !original.isEmpty && (kind == .food || tags.isEmpty || (kind == .alcohol && tags.contains("Spirits"))) {
            tags.insert(original)
        }
        return tags
    }
}

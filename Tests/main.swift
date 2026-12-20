import Foundation

func parse(_ path: String) throws -> [Serving] {
    let json = try Data(contentsOf: URL(fileURLWithPath: path))
    return try MenuParser.parse(json, area: "Bar")
}

let sample = """
{"data":{"name":"Food","categories":[{"name":"Small plates","itemGroups":[{"items":[
{"id":1,"name":"Chicken wrap","description":"  Served with BBQ sauce.  ","itemType":"product","calories":450,"options":{"portion":{"options":[
{"label":"Regular","isDefault":true,"value":{"price":{"value":3,"currency":"GBP"}}},
{"label":"Large","value":{"calories":600,"price":{"value":5,"currency":"GBP"}}}]}}},
{"id":2,"name":"Chips","itemType":"product","calories":550,"isOutOfStock":true,"options":{"portion":{"options":[
{"label":"Regular","value":{"price":{"value":1,"currency":"GBP"}}}]}}}
]}]},{"name":"Cider","itemGroups":[{"items":[
{"id":3,"name":"Apple","itemType":"product","description":"5% ABV","options":{"portion":{"options":[
{"label":"Third pint","value":{"price":{"value":1.5,"currency":"GBP"}}},
{"label":"Half pint","value":{"price":{"value":2,"currency":"GBP"}}},
{"label":"Pint","value":{"price":{"value":3,"currency":"GBP"}}}]}}}
]}]}]}}
"""
let items = try MenuParser.parse(Data(sample.utf8), area: "Bar")
let ranked = Serving.ranked(items + items)
precondition(ranked.count == 3)
precondition(ranked[0].menuDescription == "Served with BBQ sauce.")
precondition(ranked[2].menuDescription == "5% ABV")
let missing = sample.replacingOccurrences(of: "  Served with BBQ sauce.  ", with: " ")
let blankItems = try MenuParser.parse(Data(missing.utf8), area: "Bar")
precondition(blankItems[0].menuDescription.isEmpty)
precondition(ranked[0].score == 150 && ranked[0].categories == ["Light bites", "Chicken", "Small plates"])
precondition(ranked[1].score == 120)
precondition(ranked[2].amount == 2.84 && items[3].amount == 1.42)
precondition(abs(items[2].amount - 2.84 / 3) < 0.00001)
precondition(ranked[2].categories == ["Ciders"])
precondition(ranked[2].portionSummary == "Pint · 5% ABV")
precondition(Serving.ranked(Array(items.dropLast())).last?.portion == "Half pint")
let closed = try MenuParser.parse(Data(sample.utf8), area: "Bar", orderable: false)
precondition(closed.count == items.count && closed.allSatisfy { !$0.orderable })
let closedDrinks = Serving.ranked(closed).filter { $0.kind == .alcohol }
precondition(closedDrinks.count == 1 && closedDrinks[0].portionSummary == "Pint · Off hours · 5% ABV")
let inactive = sample.replacingOccurrences(of: #""name":"Food""#, with: #""name":"Drinks","canOrder":false"#)
let inactiveItems = try MenuParser.parse(Data(inactive.utf8), area: "Bar")
precondition(inactiveItems.contains { $0.kind == .alcohol && !$0.orderable })
precondition(Serving.ranked(closed + items).allSatisfy { $0.orderable })
for path in CommandLine.arguments.dropFirst() {
    let menu = Serving.ranked(try parse(path))
    precondition(!menu.isEmpty)
    for kind in SectionKind.allCases {
        let results = menu.filter { $0.kind == kind }
        print(path, kind, results.count, results.prefix(3).map { "\($0.name) \($0.portion) \($0.amount) / \($0.price)" })
    }
}

func breakfast(_ names: [String], group: String = "") throws -> [Serving] {
    let products: [[String: Any]] = names.enumerated().map { index, name in
        ["id": 100 + index, "name": name, "itemType": "product", "calories": 195,
         "options": ["portion": ["options": [
            ["label": "Standard", "value": ["price": ["value": 0.4 + Double(index), "currency": "GBP"]]]
         ]]]]
    }
    let category: [String: Any] = ["name": "Breakfast", "itemGroups": [["name": group, "items": products]]]
    let data = try JSONSerialization.data(withJSONObject: ["data": ["categories": [category]]])
    return try MenuParser.parse(data, area: "Bar")
}

let extras = ["Maple-flavour syrup", "Hollandaise sauce", "Grated cheese", "1 fried egg",
              "Single egg", "Hash brown", "Chips", "Onion rings", "Burger sauce", "Breakfast extras"]
let meals = ["Sausage butty", "Bacon butty", "Eggs Benedict", "Traditional breakfast",
             "Jacket potato with cheese", "Fish & chips", "Chicken burger with chips"]
let mixed = try breakfast(extras + meals)
precondition(Serving.ranked(mixed).map(\.name) == meals)
precondition(Serving.ranked(Array(mixed.prefix(extras.count))).isEmpty)
let cheap = try breakfast(["Egg butty"])
precondition(Serving.ranked(cheap).first?.price == 0.4)
let excluded = try breakfast(["Breakfast burger"], group: "Add-ons")
precondition(!Serving.ranked(excluded + items).contains { $0.categories.contains("Breakfast") })
for section in ["Sides", "Desserts", "Snacks", "Sauces", "Breakfast extras"] {
    precondition(!MealEligibility.includes("Chocolate pancakes", section: section, group: ""))
}
print("Ranking checks passed")

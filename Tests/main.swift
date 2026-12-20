import Foundation

func parse(_ path: String) throws -> [Serving] {
    let json = try Data(contentsOf: URL(fileURLWithPath: path))
    return try MenuParser.parse(json, area: "Bar")
}

let sample = """
{"data":{"name":"Food","categories":[{"name":"Small plates","itemGroups":[{"items":[
{"id":1,"name":"Chicken bites","itemType":"product","calories":450,"options":{"portion":{"options":[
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
precondition(ranked.count == 5)
precondition(ranked[0].score == 150 && ranked[0].categories == ["Light bites", "Chicken"])
precondition(ranked[1].score == 120)
precondition(ranked[2].amount == 2.84 && ranked[3].amount == 1.42)
precondition(abs(ranked[4].amount - 2.84 / 3) < 0.00001)
precondition(ranked[2].categories == ["Ciders"])
for path in CommandLine.arguments.dropFirst() {
    let menu = Serving.ranked(try parse(path))
    precondition(!menu.isEmpty)
    for kind in SectionKind.allCases {
        let results = menu.filter { $0.kind == kind }
        print(path, kind, results.count, results.prefix(3).map { "\($0.name) \($0.portion) \($0.amount) / \($0.price)" })
    }
}
print("Ranking checks passed")

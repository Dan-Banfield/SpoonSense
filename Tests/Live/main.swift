import Foundation

// Run manually with swiftc -swift-version 6 SpoonSense/{Menu,PubService}.swift Tests/Live/main.swift -o /tmp/live && /tmp/live
let service = PubService()
let pubs = try await service.pubs()
guard let pub = pubs.first(where: { $0.id == "jdw/venues/789" }) else {
    fatalError("The Sugar Loaf is missing from the venue list")
}
let board = try await service.board(for: pub)
for kind in SectionKind.allCases {
    let results = board.servings.filter { $0.kind == kind }
    guard let winner = results.first else { fatalError("Missing \(kind) rankings") }
    print(pub.name, kind, results.count, winner.name, winner.portionSummary)
}
precondition(!board.incomplete)

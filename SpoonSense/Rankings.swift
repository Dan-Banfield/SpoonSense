import SwiftUI

private extension Serving {
    var colour: Color { kind == .food ? .honey : .mintLeaf }
    var cost: String { price.formatted(.currency(code: currency).locale(Locale(identifier: "en_GB"))) }
    var total: String { amount.formatted(.number.precision(.fractionLength(0...2))) + " " + kind.measure }
    var ratio: String { score.formatted(.number.precision(.fractionLength(kind == .food ? 0 : 2))) }
    var metric: String { kind.measure + (currency == "GBP" ? " / £" : " / €") }
}

struct Rankings: View {
    let pub: Pub
    let service: PubService
    @State private var board: Board?
    @State private var failed = false
    @State private var kind = SectionKind.food
    @State private var category = "All"
    @State private var detail: Serving?
    @State private var loading = false
    @State private var updated = Date.distantPast
    @Environment(\.scenePhase) private var phase

    var body: some View {
        let items = board?.servings.filter { $0.kind == kind } ?? []
        let categories = ["All"] + Set(items.flatMap(\.categories)).subtracting(["All"]).sorted()
        let visible = category == "All" ? items : items.filter { $0.categories.contains(category) }
        VStack(spacing: 12) {
            HStack(spacing: 4) {
                ForEach(SectionKind.allCases, id: \.self) { tab in
                    Button {
                        kind = tab
                        category = "All"
                    } label: {
                        Label(tab.rawValue, systemImage: tab == .food ? "fork.knife" : "wineglass.fill")
                            .font(.headline).frame(maxWidth: .infinity).padding(.vertical, 12)
                            .foregroundStyle(tab == kind ? Color.ink : Color.cream)
                            .background(tab == kind ? Color.cream : Color.clear, in: Capsule())
                    }.accessibilityAddTraits(tab == kind ? .isSelected : [])
                }
            }.padding(4).background(.white.opacity(0.09), in: Capsule()).padding(.horizontal)
            if categories.count > 1 {
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(categories, id: \.self) { label in
                            Button(label) { category = label }
                                .font(.subheadline.bold()).padding(.horizontal, 16).padding(.vertical, 10)
                                .foregroundStyle(category == label ? Color.ink : Color.cream)
                                .background(category == label ? (kind == .food ? Color.honey : Color.mintLeaf) : .white.opacity(0.09), in: Capsule())
                                .accessibilityAddTraits(category == label ? .isSelected : [])
                        }
                    }.padding(.horizontal)
                }.scrollIndicators(.hidden).id(kind)
            }
            ScrollView {
                LazyVStack(spacing: 0) {
                    if failed || board?.incomplete == true {
                        Text(failed ? "Couldn’t update the menu." : "Some menus didn’t load. Rankings may be incomplete.")
                            .font(.subheadline).padding(.top)
                        Button("Retry") { Task { await reload() } }.disabled(loading).padding()
                    }
                    if visible.contains(where: { !$0.orderable }) {
                        Text("Off hours means the menu is unavailable now. Prices may change.")
                            .font(.footnote)
                            .multilineTextAlignment(.center)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                    }
                    if let top = visible.first {
                        Button { detail = top } label: { Winner(item: top) }.buttonStyle(.plain)
                        if visible.count > 1 {
                            HStack {
                                Text("The runners-up").font(.title3.bold())
                                Spacer()
                                Text(top.metric).font(.caption.bold()).opacity(0.75)
                            }.padding(.top, 24).padding(.bottom, 6)
                            ForEach(visible.dropFirst()) { item in
                                Button { detail = item } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 4) {
                                            Text(item.name).font(.headline)
                                            Text(item.portionSummary + " · " + item.cost)
                                                .font(.subheadline).opacity(0.75)
                                        }.multilineTextAlignment(.leading)
                                        Spacer()
                                        Text(item.ratio).font(.system(.title3, design: .rounded, weight: .bold))
                                            .foregroundStyle(item.colour).monospacedDigit()
                                    }.padding(.vertical, 14).contentShape(Rectangle())
                                }.buttonStyle(.plain)
                                Divider()
                            }
                        }
                        Text("Ranked by \(top.metric) for individually priced servings. Items without enough information are skipped.")
                            .font(.footnote).foregroundStyle(.secondary).padding(.vertical)
                    } else if loading {
                        ProgressView("Reading the menu…").padding(.top, 80)
                    } else if !failed {
                        ContentUnavailableView("No ranked \(kind.rawValue.lowercased()) yet", systemImage: "clock",
                            description: Text("This pub may be outside serving hours or missing prices and \(kind.measure). Pull down to refresh."))
                    }
                }.padding(.horizontal, 18).padding(.top, 4)
            }
            .id(kind.rawValue + category)
            .refreshable { await reload() }
        }
        .task { await reload() }
        .onChange(of: phase) { _, newPhase in
            if newPhase == .active && Date().timeIntervalSince(updated) > 300 {
                Task { await reload() }
            }
        }
        .sheet(item: $detail) { item in
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(item.name).font(.title.bold())
                    Text(item.orderable ? item.portion : item.portionSummary).font(.headline)
                    Text(item.source).foregroundStyle(.secondary)
                    Divider()
                    Text("\(item.total) ÷ \(item.cost) = \(item.ratio) \(item.metric)")
                        .font(.title3.bold()).foregroundStyle(item.colour)
                    if let abv = item.abv { Text("\(abv.formatted())% ABV") }
                    if !item.menuDescription.isEmpty {
                        Text(item.menuDescription).font(.subheadline)
                    }
                }.frame(maxWidth: .infinity, alignment: .leading).padding(28)
            }
            .presentationBackground(Color.ink).presentationDetents([.medium, .large]).presentationDragIndicator(.visible)
        }
    }

    private func reload() async {
        guard !loading else { return }
        loading = true
        defer { loading = false }
        do {
            let next = try await service.board(for: pub)
            if !next.servings.contains(where: { $0.kind == kind && $0.categories.contains(category) }) {
                category = "All"
            }
            board = next
            failed = false
            updated = Date()
        } catch {
            if !Task.isCancelled { failed = true }
        }
    }
}

private struct Winner: View {
    let item: Serving

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("BEST VALUE", systemImage: "crown.fill").font(.caption.bold()).tracking(1.5)
                Spacer()
                Text(item.cost).font(.title3.bold()).monospacedDigit()
            }
            Text(item.name).font(.system(.largeTitle, design: .rounded, weight: .black))
                .tracking(-0.8).multilineTextAlignment(.leading)
            Text(item.portionSummary + " · " + item.total).font(.subheadline.weight(.medium))
            HStack(spacing: 0) {
                Circle().frame(width: 20, height: 20)
                Rectangle().stroke(style: StrokeStyle(lineWidth: 1, dash: [5, 5])).frame(height: 1).opacity(0.45)
                Circle().frame(width: 20, height: 20)
            }.padding(.horizontal, -32)
            HStack {
                Text(item.ratio).font(.system(.largeTitle, design: .rounded, weight: .black))
                Text(item.metric).font(.headline)
                Spacer()
                Image(systemName: "arrow.up.right.circle.fill").font(.title2)
            }
        }.foregroundStyle(Color.ink).padding(22)
            .background(item.colour, in: RoundedRectangle(cornerRadius: 26))
            .clipShape(RoundedRectangle(cornerRadius: 26))
    }
}

import SwiftUI

extension Color {
    static let ink = Color(red: 0.141, green: 0.094, blue: 0.196)
    static let honey = Color(red: 1, green: 0.796, blue: 0.29)
    static let cream = Color(red: 1, green: 0.96, blue: 0.86)
    static let mintLeaf = Color(red: 0.57, green: 0.9, blue: 0.76)
}

@main
struct SpoonSenseApp: App {
    var body: some Scene {
        WindowGroup {
            Home().preferredColorScheme(.dark).tint(.honey)
        }
    }
}

struct Home: View {
    @State private var service = PubService()
    @State private var pubs = [Pub]()
    @AppStorage("pub") private var selectedID = ""
    @State private var picking = false
    @State private var failed = false

    private var selected: Pub? { pubs.first { $0.id == selectedID } }

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 4) {
                Image("Mascot").resizable().frame(width: 48, height: 48).accessibilityHidden(true)
                Text("SpoonSense").font(.system(.title, design: .rounded, weight: .black))
                    .tracking(-1)
                Spacer()
                if selected != nil {
                    Button { picking = true } label: {
                        Image(systemName: "location.fill").frame(width: 28, height: 30)
                    }.buttonStyle(.glass).accessibilityLabel("Change pub")
                }
            }.padding(.horizontal).padding(.vertical, 8)

            if let selected {
                Button { picking = true } label: {
                    HStack {
                        Text(selected.name).font(.headline).multilineTextAlignment(.leading)
                        Image(systemName: "chevron.down").font(.caption.bold())
                        Spacer()
                    }.padding(.horizontal, 22).padding(.vertical, 10).contentShape(Rectangle())
                }
                Rankings(pub: selected, service: service).id(selected.id)
            } else if !pubs.isEmpty {
                PubPicker(pubs: pubs, selectedID: "", choose: select)
            } else if failed {
                ContentUnavailableView {
                    Label("Pubs didn’t load", systemImage: "wifi.exclamationmark")
                } actions: { Button("Try again") { Task { await load() } } }
            } else {
                Spacer()
                ProgressView("Finding pubs…")
                Spacer()
            }
        }
        .foregroundStyle(Color.cream)
        .background(Color.ink.ignoresSafeArea())
        .task { if pubs.isEmpty { await load() } }
        .sheet(isPresented: $picking) {
            PubPicker(pubs: pubs, selectedID: selectedID, choose: select)
        }
    }

    private func select(_ pub: Pub) {
        selectedID = pub.id
        picking = false
    }

    private func load() async {
        failed = false
        pubs = (try? await service.pubs()) ?? []
        failed = pubs.isEmpty
    }
}

import SwiftUI

// What changed in the rates and rules, and what it means for this person. Shared by iPhone and Mac.
// The entries, and who sees which, are src/programs/changes.js via /api/changes.
struct RuleChanges: Codable, Sendable {
    struct Item: Codable, Sendable, Identifiable {
        let id: String
        let date: String
        let upcoming: Bool
        let title: String
        let what: String
        let you: String
        let link: String
    }
    let items: [Item]

    /// For pictures and UI tests. Nothing here is anyone's own.
    static let sample = RuleChanges(items: [
        .init(id: "dental", date: "2027-01-01", upcoming: true, title: "A new $1,000 for dental",
              what: "BC pays up to $1,000 of basic dental over two calendar years. The count starts over on January 1 of every odd year.",
              you: "Whatever is left of your $1,000 is gone after December 31. Book now if you can.", link: "https://www2.gov.bc.ca"),
        .init(id: "cdb", date: "2026-07-01", upcoming: false, title: "The Canada Disability Benefit went up",
              what: "The most it pays went from $200 to $204.20 a month.",
              you: "If you get the full amount, that is $4.20 more a month, or $50.40 a year.", link: "https://www.canada.ca"),
    ])
}

@MainActor
struct ChangesView: View {
    let fetch: () async throws -> RuleChanges

    @State private var items: [RuleChanges.Item]?
    @State private var failed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            if let items {
                if items.isEmpty { Text("Nothing new in the last year").foregroundStyle(.secondary) }
                ForEach(items) { row($0) }
            } else if failed {
                Text("Couldn't load this. Check your connection and try again.").foregroundStyle(.secondary)
                Button("Try again") { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await load() }
    }

    private func load() async {
        failed = false
        do { items = try await fetch().items } catch { failed = items == nil }
    }

    private func row(_ c: RuleChanges.Item) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Group {
                if c.upcoming { Text("Starts \(Self.day(c.date))") } else { Text("Since \(Self.day(c.date))") }
            }
            .font(.footnote).foregroundStyle(.secondary)
            Text(c.title).font(.headline)
            Text(c.what).font(.subheadline).foregroundStyle(.secondary)
            Text(c.you).font(.subheadline).padding(.top, 4)
            if let url = URL(string: c.link) { Link("Official page", destination: url).font(.subheadline.weight(.medium)).padding(.top, 4) }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    /// "2026-07-01" as "July 1, 2026", the same day in every time zone.
    static func day(_ iso: String) -> String {
        let parts = iso.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3, let date = Calendar.current.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)) else { return iso }
        return date.formatted(date: .long, time: .omitted)
    }
}

import SwiftUI

private func formattedMessageDate(_ raw: String) -> String {
    guard let date = DateParsing.parse(raw) else { return raw }
    let f = RelativeDateTimeFormatter()
    f.unitsStyle = .abbreviated
    return f.localizedString(for: date, relativeTo: Date())
}

@MainActor
struct MessagesView: View {
    @Environment(AppState.self) private var appState
    @State private var expanded: String? = nil

    var body: some View {
        ScrollView {
            LazyVStack(spacing: 0) {
                let items = appState.statusMessageItems
                if items.isEmpty {
                    Text("No messages")
                        .foregroundStyle(.secondary)
                        .padding(32)
                } else {
                    ForEach(Array(items.enumerated()), id: \.element.id) { i, message in
                        MessageRow(
                            message: message,
                            isRead: appState.readMessageIds.contains(message.id),
                            isExpanded: expanded == message.id
                        ) {
                            withAnimation(.easeInOut(duration: 0.2)) {
                                expanded = (expanded == message.id) ? nil : message.id
                            }
                            if !appState.readMessageIds.contains(message.id) {
                                Task { await appState.markMessageRead(message.id) }
                            }
                        }
                        if expanded == message.id {
                            ReplyDraftView(text: message.text) { try await APIClient.shared.messageReply(text: $0) }
                                .padding(.horizontal, 20)
                                .padding(.bottom, 14)
                        }
                        if i < items.count - 1 {
                            Divider()
                                .padding(.leading, 70)
                        }
                    }
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        // Opening the tab reads everything; tap-per-row alone left the badge stuck.
        .task(id: appState.statusMessageItems.map(\.id)) {
            await appState.markAllMessagesRead()
        }
        .refreshable {
            await appState.refreshDashboard()
        }
    }
}

@MainActor
private struct MessageRow: View {
    let message: DashboardData.StatusMessage
    let isRead: Bool
    let isExpanded: Bool
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 12) {
                ZStack {
                    Circle()
                        .fill(message.actionRequired ? Color.red : isRead ? Color(.tertiarySystemFill) : Color.talliBlue)
                        .frame(width: 38, height: 38)
                    Image(systemName: MessageSymbol.name(kind: message.kind, actionRequired: message.actionRequired))
                        .font(.system(.footnote, weight: .bold))
                        .foregroundStyle(isRead && !message.actionRequired ? Color.secondary : Color.white)
                        .accessibilityHidden(true)
                    if !isRead {
                        Circle()
                            .fill(Color.primary)
                            .frame(width: 8, height: 8)
                            .offset(x: 17, y: -17)
                    }
                }

                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(message.text)
                            .font(.system(.subheadline, weight: isRead ? .regular : .semibold))
                            .foregroundStyle(Color.primary)
                            .lineLimit(isExpanded ? nil : 2)
                            .multilineTextAlignment(.leading)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        if let ts = message.timestamp {
                            Text(formattedMessageDate(ts))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Image(systemName: isExpanded ? "chevron.down" : "chevron.right")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.tertiary)
                            .accessibilityHidden(true)
                    }
                }
                .padding(.top, 8)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel((message.actionRequired ? "Action required. " : "") + message.text)
        .accessibilityHint("Opens the message and a reply draft")
        .background(isExpanded ? Color(.secondarySystemGroupedBackground) : Color.clear)
    }
}

#Preview {
    NavigationStack {
        MessagesView()
            .environment(AppState())
    }
}

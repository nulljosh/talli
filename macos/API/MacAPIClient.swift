import Foundation

enum MacAPIError: Error, LocalizedError {
    case unauthorized
    case serverError(Int)
    case invalidResponse
    case decodingError(Error)
    case networkError(Error)

    var errorDescription: String? {
        switch self {
        case .unauthorized: return "Session expired. Please sign in again."
        case .serverError(let code): return "Server error (\(code))."
        case .invalidResponse: return "Invalid response from server."
        case .decodingError(let error): return "Parse error: \(error.localizedDescription)"
        case .networkError(let error): return "Network error: \(error.localizedDescription)"
        }
    }
}

final class MacAPIClient: @unchecked Sendable {
    static let shared = MacAPIClient()

    // swiftlint:disable:next force_unwrapping
    private let baseURL = URL(string: "https://talli.jaybulb.com")!
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    private init() {
        let config = URLSessionConfiguration.default
        config.httpCookieAcceptPolicy = .always
        config.httpShouldSetCookies = true
        config.httpCookieStorage = .shared
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        session = URLSession(configuration: config)
    }

    func login(username: String, password: String) async throws -> MacLoginResponse {
        var request = URLRequest(url: baseURL.appending(path: "api/login"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try encoder.encode(MacLoginRequest(username: username, password: password))

        let data: Data
        do {
            (data, _) = try await session.data(for: request)
        } catch {
            throw MacAPIError.networkError(error)
        }

        // A fresh login attempt's 401 means BC Self-Serve rejected the credentials,
        // not that an existing session expired -- decode it like a normal response
        // so the real failure reason reaches the UI instead of a generic message.
        do {
            return try decoder.decode(MacLoginResponse.self, from: data)
        } catch {
            throw MacAPIError.decodingError(error)
        }
    }

    func sessionCheck() async throws -> Bool {
        var request = URLRequest(url: baseURL.appending(path: "api/session-check"))
        request.httpMethod = "GET"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (_, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { return false }
        return http.statusCode == 200
    }

    func logout() async throws {
        var request = URLRequest(url: baseURL.appending(path: "api/logout"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        let (_, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, 200..<300 ~= http.statusCode else { return }
    }

    func latest() async throws -> MacDashboardData {
        try await send(path: "api/mobile", responseType: MacDashboardData.self)
    }

    /// Triggers a fresh scrape, then fetches parsed mobile data.
    ///
    /// A failed/slow live scrape must not fail the whole refresh -- api/mobile
    /// still returns usable (cached or computed) data on its own, so throwing
    /// here reported a healthy dashboard as fully offline. The caller gets the
    /// scrape outcome instead and surfaces it quietly. Mirrors iOS APIClient.
    func check() async throws -> (data: MacDashboardData, scrapeSucceeded: Bool) {
        var scrapeSucceeded = true
        do {
            _ = try await send(path: "api/check", responseType: MacCheckResponse.self)
        } catch {
            scrapeSucceeded = false
        }
        let data = try await send(path: "api/mobile", responseType: MacDashboardData.self)
        return (data, scrapeSucceeded)
    }

    /// The picture the server picked for this person. `next` asks it for another one.
    func picture(next: Bool = false) async throws -> Data? {
        struct R: Decodable { let avatarUrl: String? }
        let r = try await next ? send(path: "api/avatar", method: "POST", responseType: R.self) : send(path: "api/profile", responseType: R.self)
        guard let path = r.avatarUrl, let url = URL(string: path, relativeTo: baseURL) else { return nil }
        return try await URLSession.shared.data(from: url).0
    }

    func getReportStatus() async throws -> (months: [String: String], pwdApproved: Bool, assistance: AssistanceKind?, report: ReportDraft?) {
        struct R: Decodable { let reportMonths: [String: String]?; let pwdApproved: Bool?; let assistance: String?; let report: ReportDraft? }
        let r = try await send(path: "api/report-status", responseType: R.self)
        return (r.reportMonths ?? [:], r.pwdApproved ?? false, r.assistance.flatMap(AssistanceKind.init), r.report)
    }

    func setAssistance(_ kind: AssistanceKind) async throws {
        struct Body: Encodable { let status: String }
        struct Resp: Decodable { let status: String? }
        _ = try await send(path: "api/pwd-profile", method: "POST", body: Body(status: kind.status), responseType: Resp.self)
    }

    func setReportStatus(month: String, filed: Bool) async throws {
        struct Body: Encodable { let month: String; let filed: Bool }
        struct Resp: Decodable { let reportMonths: [String: String]? }
        _ = try await send(path: "api/report-status", method: "POST", body: Body(month: month, filed: filed), responseType: Resp.self)
    }

    func benefitFinder(answers: [String: [String]]?) async throws -> BenefitFinder {
        if let answers {
            return try await send(path: "api/benefit-finder", method: "POST", body: BenefitFinderRequest(answers: answers), responseType: BenefitFinder.self)
        }
        return try await send(path: "api/benefit-finder", responseType: BenefitFinder.self)
    }

    /// Federal-only finder (src/programs/finder.js, scope federal): public, for people without a BC account; nothing is saved.
    func federalFinder(answers: [String: [String]]?) async throws -> BenefitFinder {
        if let answers {
            return try await send(path: "api/federal-finder", method: "POST", body: BenefitFinderRequest(answers: answers), responseType: BenefitFinder.self)
        }
        return try await send(path: "api/federal-finder", responseType: BenefitFinder.self)
    }

    /// Alberta and Ontario rules, dates and report windows (public /api/open/provinces), for people outside BC.
    func provinces() async throws -> ProvinceList {
        try await send(path: "api/open/provinces", responseType: ProvinceList.self)
    }

    /// Raw requests for the document vault: ciphertext in and out, so no JSON decoding.
    var vault: VaultAPI {
        VaultAPI { path, method, body, contentType in
            try await MacAPIClient.shared.rawRequest(path: path, method: method, body: body, contentType: contentType)
        }
    }

    fileprivate func rawRequest(path: String, method: String, body: Data?, contentType: String) async throws -> Data {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        if let body {
            request.httpBody = body
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else { throw URLError(.badServerResponse) }
        return data
    }

    var trustedHelpers: TrustedHelperAPI {
        struct Ack: Decodable { let ok: Bool }
        return TrustedHelperAPI(
            list: { try await MacAPIClient.shared.send(path: "api/helpers", responseType: TrustedHelpers.self) },
            create: { name in try await MacAPIClient.shared.send(path: "api/helpers", method: "POST", body: HelperRequest(name: name), responseType: NewHelper.self) },
            remove: { id in _ = try await MacAPIClient.shared.send(path: "api/helpers/\(id)", method: "DELETE", responseType: Ack.self) }
        )
    }

    func moneyLog(save: MoneyLogRequest?) async throws -> MoneyLog {
        if let save {
            return try await send(path: "api/money-log", method: "POST", body: save, responseType: MoneyLog.self)
        }
        return try await send(path: "api/money-log", responseType: MoneyLog.self)
    }

    func budget(save: BudgetRequest?) async throws -> Budget {
        if let save {
            return try await send(path: "api/budget", method: "POST", body: save, responseType: Budget.self)
        }
        return try await send(path: "api/budget", responseType: Budget.self)
    }

    func lifeChange(save: LifeRequest?) async throws -> LifeChange {
        if let save {
            return try await send(path: "api/life", method: "POST", body: save, responseType: LifeChange.self)
        }
        return try await send(path: "api/life", responseType: LifeChange.self)
    }

    func whatIf(_ request: WhatIfRequest) async throws -> WhatIf {
        try await send(path: "api/whatif", method: "POST", body: request, responseType: WhatIf.self)
    }

    func household(save: HouseholdRequest?) async throws -> Household {
        if let save {
            return try await send(path: "api/household", method: "POST", body: save, responseType: Household.self)
        }
        return try await send(path: "api/household", responseType: Household.self)
    }

    func monthlyReport() async throws -> ReportDraft {
        try await send(path: "api/report", responseType: ReportDraft.self)
    }

    func changes() async throws -> RuleChanges {
        try await send(path: "api/changes", responseType: RuleChanges.self)
    }

    func taxes(filedYears: [String]?) async throws -> TaxTime {
        if let filedYears {
            struct Body: Codable { let filedYears: [String] }
            _ = try await send(path: "api/cra/filing-status", method: "POST", body: Body(filedYears: filedYears), responseType: Body.self)
        }
        return try await send(path: "api/taxes", responseType: TaxTime.self)
    }

    func taxEstimate(_ request: TaxEstimateRequest) async throws -> TaxEstimate {
        try await send(path: "api/taxes/estimate", method: "POST", body: request, responseType: TaxEstimate.self)
    }

    func serviceRequests() async throws -> ServiceRequests {
        try await send(path: "api/requests", responseType: ServiceRequests.self)
    }

    func messageReply(text: String) async throws -> MessageReply {
        try await send(path: "api/message-reply", method: "POST", body: MessageReplyRequest(text: text), responseType: MessageReply.self)
    }

    func reconsideration(received: String?) async throws -> Reconsideration {
        if let received {
            return try await send(path: "api/reconsideration", method: "POST", body: ReconsiderationRequest(received: received), responseType: Reconsideration.self)
        }
        return try await send(path: "api/reconsideration", responseType: Reconsideration.self)
    }

    func missedPayment() async throws -> MissedPayment {
        try await send(path: "api/missed-payment", responseType: MissedPayment.self)
    }

    /// Month keys (YYYY-MM) whose cheque is marked as received, with when it was marked.
    private struct PaidStatus: Decodable { let paidMonths: [String: String] }

    func paidMonths() async throws -> [String: String] {
        try await send(path: "api/paid-status", responseType: PaidStatus.self).paidMonths
    }

    func readMessages() async throws -> [String] {
        try await send(path: "api/read-messages", responseType: ReadMessages.self).readIds
    }

    func markMessagesRead(_ ids: [String]) async throws {
        struct Body: Encodable { let readIds: [String] }
        _ = try await send(path: "api/read-messages", method: "POST", body: Body(readIds: ids), responseType: ReadMessages.self)
    }

    func setPaid(_ paid: Bool, month: String) async throws -> [String: String] {
        struct Body: Encodable { let paid: Bool; let month: String }
        return try await send(path: "api/paid-status", method: "POST", body: Body(paid: paid, month: month), responseType: PaidStatus.self).paidMonths
    }

    func supplements(save: SupplementsRequest?) async throws -> Supplements {
        if let save {
            return try await send(path: "api/supplements", method: "POST", body: save, responseType: Supplements.self)
        }
        return try await send(path: "api/supplements", responseType: Supplements.self)
    }

    func rdspTracker(patch: RdspTrackerRequest?) async throws -> RdspTracker {
        if let patch {
            return try await send(path: "api/rdsp-tracker", method: "POST", body: patch, responseType: RdspTracker.self)
        }
        return try await send(path: "api/rdsp-tracker", responseType: RdspTracker.self)
    }

    func widgetToken() async throws -> String {
        struct TokenResponse: Decodable { let token: String }
        let response = try await send(path: "api/widget-token", responseType: TokenResponse.self)
        return response.token
    }

    fileprivate func send<Response: Decodable>(
        path: String,
        method: String = "GET",
        responseType: Response.Type
    ) async throws -> Response {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return try await execute(request, responseType: responseType)
    }

    fileprivate func send<Body: Encodable, Response: Decodable>(
        path: String,
        method: String,
        body: Body,
        responseType: Response.Type
    ) async throws -> Response {
        var request = URLRequest(url: baseURL.appending(path: path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try encoder.encode(body)
        return try await execute(request, responseType: responseType)
    }

    private func execute<Response: Decodable>(
        _ request: URLRequest,
        responseType: Response.Type
    ) async throws -> Response {
        let data: Data
        let urlResponse: URLResponse

        do {
            (data, urlResponse) = try await session.data(for: request)
        } catch {
            // No network: the last good copy of this screen beats an error.
            if let cached = OfflineCache.load(for: request), let value = try? decoder.decode(Response.self, from: cached) {
                return value
            }
            throw MacAPIError.networkError(error)
        }

        guard let http = urlResponse as? HTTPURLResponse else {
            throw MacAPIError.invalidResponse
        }

        switch http.statusCode {
        case 200...299: break
        case 401: throw MacAPIError.unauthorized
        default: throw MacAPIError.serverError(http.statusCode)
        }

        do {
            let value = try decoder.decode(Response.self, from: data)
            OfflineCache.save(data, for: request)
            return value
        } catch {
            throw MacAPIError.decodingError(error)
        }
    }
}

private struct MacLoginRequest: Encodable {
    let username: String
    let password: String
}

private struct MacCheckResponse: Decodable {
    let success: Bool?
}

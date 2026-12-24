import Foundation 

enum APIClientError: Error, LocalizedError {
    case unauthorized
    case rateLimited
    case serverError(Int)
    case invalidResponse
    case decodingError(Error)
    case networkError(Error)

    var errorDescription: String? {
        switch self {
        case .unauthorized:
            return "Session expired. Please sign in again."
        case .rateLimited:
            return "Too many sign-in attempts. Wait 15 minutes and try again."
        case .serverError(let code):
            return "Server error (\(code))."
        case .invalidResponse:
            return "Invalid response from server."
        case .decodingError(let error):
            return "Failed to parse server response: \(error.localizedDescription)"
        case .networkError(let error):
            let nsError = error as NSError
            if nsError.code == NSURLErrorSecureConnectionFailed {
                return "TLS error — this network may use SSL inspection (school/work WiFi). Switch to cellular and try again."
            }
            return "Network error: \(error.localizedDescription)"
        }
    }
}

final class APIClient: @unchecked Sendable {
    static let shared = APIClient()

    // swiftlint:disable:next force_unwrapping
    private let baseURL = URL(string: "https://talli.jaybulb.com")!
    private let session: URLSession
    private let decoder = JSONDecoder()
    private let encoder = JSONEncoder()

    private init() {
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieAcceptPolicy = .always
        configuration.httpShouldSetCookies = true
        configuration.httpCookieStorage = .shared
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        // /api/mobile can block on a cold-cache portal scrape (server allows 45s).
        // A 15s client timeout turned that into a permanently empty dashboard.
        configuration.timeoutIntervalForRequest = 60
        configuration.timeoutIntervalForResource = 90

        session = URLSession(configuration: configuration)
    }

    func login(username: String, password: String) async throws -> LoginResponse {
        var request = URLRequest(url: baseURL.appending(path: "api/login"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try encoder.encode(LoginRequest(username: username, password: password))

        let data: Data
        let urlResponse: URLResponse
        do {
            (data, urlResponse) = try await session.data(for: request)
        } catch {
            throw APIClientError.networkError(error)
        }

        guard urlResponse is HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }

        // Always decode body — server includes the real error message regardless of status
        if let result = try? decoder.decode(LoginResponse.self, from: data) {
            return result
        }

        throw APIClientError.invalidResponse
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
        try await executeVoid(request)
    }

    func latest() async throws -> DashboardData {
        try await send(path: "api/mobile", responseType: DashboardData.self)
    }

    /// Triggers a fresh scrape, then fetches parsed mobile data.
    ///
    /// A failed/slow live scrape must not block reading the dashboard --
    /// api/mobile always returns usable (cached or computed) data on its own.
    /// But the caller still needs to know the scrape leg failed, otherwise a
    /// wedged scrape looks identical to a healthy sync and goes unnoticed
    /// (which is exactly how a 429 stayed wedged for months).
    func check() async throws -> (data: DashboardData, scrapeSucceeded: Bool) {
        var scrapeSucceeded = true
        do {
            _ = try await send(path: "api/check", responseType: CheckResponse.self)
        } catch {
            scrapeSucceeded = false
        }
        let data = try await send(path: "api/mobile", responseType: DashboardData.self)
        return (data, scrapeSucceeded)
    }

    func getReadMessages() async throws -> ReadMessages {
        try await send(path: "api/read-messages", responseType: ReadMessages.self)
    }

    func markMessagesRead(ids: [String]) async throws -> ReadMessages {
        try await send(
            path: "api/read-messages",
            method: "POST",
            body: ReadMessagesRequest(readIds: ids),
            responseType: ReadMessages.self
        )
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

    func getPaidStatus() async throws -> PaidStatus {
        try await send(path: "api/paid-status", responseType: PaidStatus.self)
    }

    func setPaidStatus(paid: Bool, month: String) async throws -> PaidStatus {
        try await send(
            path: "api/paid-status",
            method: "POST",
            body: PaidStatusRequest(paid: paid, month: month),
            responseType: PaidStatus.self
        )
    }

    func getProfile() async throws -> ProfileResponse {
        try await send(path: "api/profile", responseType: ProfileResponse.self)
    }

    /// The server picks the next portrait for this user and returns where it lives.
    func regenerateAvatar() async throws -> String? {
        try await send(path: "api/avatar", method: "POST", responseType: AvatarResponse.self).avatarUrl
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
            try await APIClient.shared.rawRequest(path: path, method: method, body: body, contentType: contentType)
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
            list: { try await APIClient.shared.send(path: "api/helpers", responseType: TrustedHelpers.self) },
            create: { name in try await APIClient.shared.send(path: "api/helpers", method: "POST", body: HelperRequest(name: name), responseType: NewHelper.self) },
            remove: { id in _ = try await APIClient.shared.send(path: "api/helpers/\(id)", method: "DELETE", responseType: Ack.self) }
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

        do {
            request.httpBody = try encoder.encode(body)
        } catch {
            throw APIClientError.decodingError(error)
        }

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
            throw APIClientError.networkError(error)
        }

        guard let response = urlResponse as? HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }

        switch response.statusCode {
        case 200...299:
            break
        case 401:
            throw APIClientError.unauthorized
        case 429:
            throw APIClientError.rateLimited
        default:
            throw APIClientError.serverError(response.statusCode)
        }

        do {
            let value = try decoder.decode(Response.self, from: data)
            OfflineCache.save(data, for: request)
            return value
        } catch {
            throw APIClientError.decodingError(error)
        }
    }

    private func executeVoid(_ request: URLRequest) async throws {
        let _: Data
        let urlResponse: URLResponse

        do {
            (_, urlResponse) = try await session.data(for: request)
        } catch {
            throw APIClientError.networkError(error)
        }

        guard let response = urlResponse as? HTTPURLResponse else {
            throw APIClientError.invalidResponse
        }

        switch response.statusCode {
        case 200...299:
            return
        case 401:
            throw APIClientError.unauthorized
        case 429:
            throw APIClientError.rateLimited
        default:
            throw APIClientError.serverError(response.statusCode)
        }
    }
}

private struct LoginRequest: Encodable {
    let username: String
    let password: String
}

private struct CheckResponse: Decodable {
    let success: Bool?
}

private struct PaidStatusRequest: Encodable {
    let paid: Bool
    let month: String
}

private struct ReadMessagesRequest: Encodable {
    let readIds: [String]
}

struct ProfileResponse: Decodable {
    let username: String?
    let avatarUrl: String?
    let pinSet: Bool?
}

private struct AvatarResponse: Decodable {
    let ok: Bool?
    let avatarUrl: String?
}

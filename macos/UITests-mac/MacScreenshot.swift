import XCTest

@MainActor
final class MacScreenshot: XCTestCase {
    /// Where the window sits, read once: on GitHub's Intel Macs every extra look at the windows can time out.
    private var frame = CGRect.zero

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    func testCaptureMacScreenshot() throws {
        try capture(dark: false)
    }

    /// Every tab in dark mode too, for QA. Same files, a "-dark" suffix.
    func testCaptureMacScreenshotDark() throws {
        try capture(dark: true)
    }

    /// Home: ticking off the cheque sticks and undoes, each row opens its page, and a tab click comes back.
    func testHomeRows() throws {
        let app = try launch(["-demoDays", "29"])
        let received = app.descendants(matching: .any)["received"].firstMatch
        XCTAssertTrue(received.waitForExistence(timeout: 10), "No row to tick off the cheque")
        XCTAssertTrue(app.staticTexts["in 29 days"].firstMatch.exists)
        XCTAssertTrue(received.label.contains("Paid yet?"), received.label)
        received.click()
        XCTAssertFalse(received.label.contains("Paid yet?"), received.label)
        save("home-ticked")
        received.click()
        XCTAssertTrue(received.label.contains("Paid yet?"), received.label)

        app.buttons["Paydays"].firstMatch.click()
        XCTAssertTrue(app.staticTexts["Diet supplement"].firstMatch.waitForExistence(timeout: 5), "Paydays did not open")
        save("paydays")
        app.buttons["Home"].firstMatch.click()
        XCTAssertTrue(received.waitForExistence(timeout: 5), "Home did not come back from Paydays")
        app.buttons["Details"].firstMatch.click()
        XCTAssertFalse(received.waitForExistence(timeout: 2), "Details did not open")
        save("details")
    }

    /// Status: every row opens, and clicking the tab again comes back.
    func testStatusRows() throws {
        let app = try launch(["-demoTab", "1"], dark: true)
        for row in ["Money tools", "Help and papers"] {
            let button = app.buttons[row].firstMatch
            XCTAssertTrue(button.waitForExistence(timeout: 5), "No row called \(row)")
            button.click()
            XCTAssertFalse(app.buttons["Help and papers"].firstMatch.waitForExistence(timeout: 2), "\(row) did not open")
            save("status-" + row.lowercased().replacingOccurrences(of: " ", with: "-"))
            if row == "Money tools" {
                app.buttons["What changed"].firstMatch.click()
                XCTAssertTrue(app.staticTexts["A new $1,000 for dental"].firstMatch.waitForExistence(timeout: 5), "What changed did not open")
                save("status-what-changed")
            }
            app.buttons["Status"].firstMatch.click()
        }
    }

    /// The late-cheque card and the tick-off row ask the same question, so only the card shows.
    func testLateChequeReplacesTheRow() throws {
        let app = try launch(["-demoLate", "YES"])
        XCTAssertTrue(app.staticTexts["Has your cheque arrived?"].firstMatch.waitForExistence(timeout: 10))
        XCTAssertFalse(app.descendants(matching: .any)["received"].firstMatch.exists)
        app.buttons["Still missing"].firstMatch.click()
        sleep(1)
        save("home-late-open")
    }

    private func launch(_ arguments: [String] = [], dark: Bool = false) throws -> XCUIApplication {
        let app = XCUIApplication()
        // See MacDemo for the flags.
        app.launchEnvironment["UITEST_SNAPSHOT"] = "1"
        app.launchEnvironment["UITEST_APPEARANCE"] = dark ? "dark" : "light"
        app.launchArguments = ["-AppleLocale", "en_CA"] + arguments
        app.launch()
        app.activate()
        // GitHub's Intel Macs can take minutes over a first start, and a question asked meanwhile times out and fails the test.
        // Waiting for a button does not fail that way, and macOS itself knows where the window is.
        XCTAssertTrue(app.buttons["Settings"].firstMatch.waitForExistence(timeout: 180), "The app never answered")
        frame = try XCTUnwrap(Self.window(), "App window never appeared")
        return app
    }

    /// The app's window as macOS lists it, without asking the app.
    private static func window() -> CGRect? {
        let all = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
        return all.filter { $0[kCGWindowOwnerName as String] as? String == "Talli" && $0[kCGWindowLayer as String] as? Int == 0 }
            .compactMap { $0[kCGWindowBounds as String].flatMap { CGRect(dictionaryRepresentation: $0 as! CFDictionary) } }
            .first { $0.width > 200 && $0.height > 200 }
    }

    private func capture(dark: Bool) throws {
        let app = try launch(dark: dark)
        sleep(2)
        let suffix = dark ? "-dark" : ""
        save("1-main" + suffix)
        for (i, page) in ["Status", "Messages", "Settings"].enumerated() {
            let item = app.buttons[page].firstMatch
            guard item.waitForExistence(timeout: 5) else { continue }
            item.click()
            sleep(2)
            save("\(i + 2)-\(page.lowercased())" + suffix)
        }
    }

    private func save(_ name: String) {
        let screen = XCUIScreen.main.screenshot().image
        let scale = CGFloat(screen.representations.first?.pixelsWide ?? 0) / max(screen.size.width, 1)
        let box = CGRect(x: frame.minX * scale, y: frame.minY * scale, width: frame.width * scale, height: frame.height * scale)
        guard let picture = screen.cgImage(forProposedRect: nil, context: nil, hints: nil)?.cropping(to: box),
              let png = NSBitmapImageRep(cgImage: picture).representation(using: .png, properties: [:]) else { return XCTFail("No picture of \(name)") }
        let shot = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        shot.name = name
        shot.lifetime = .keepAlways
        add(shot)
        let dir = NSTemporaryDirectory() + "talli-mac-screenshots"
        do {
            try FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
            try png.write(to: URL(fileURLWithPath: "\(dir)/\(name).png"))
        } catch {
            XCTFail("Screenshot write failed: \(error)")
        }
    }
}

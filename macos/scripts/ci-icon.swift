// The app's icon as this Mac draws it, light and dark, at Dock and Finder sizes: ci-icon <Talli.app> <out folder>
import AppKit
let app = CommandLine.arguments[1], out = CommandLine.arguments[2]
for (name, look) in [("light", NSAppearance.Name.aqua), ("dark", .darkAqua)] {
    NSAppearance(named: look)!.performAsCurrentDrawingAppearance {
        let icon = NSWorkspace.shared.icon(forFile: app)
        for size in [32, 128, 512] {
            let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
            NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
            icon.draw(in: NSRect(x: 0, y: 0, width: size, height: size))
            NSGraphicsContext.restoreGraphicsState()
            try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/icon-\(name)-\(size).png"))
        }
    }
}

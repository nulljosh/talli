<p align="center"><img src="web/icon-512.png" width="112" alt=""></p>

<h1 align="center">Talli</h1>

<p align="center">When your next cheque lands, and how much it is.<br>For people on disability and income assistance in BC. Free, always.</p>

<p align="center"><a href="https://talli.jaybulb.com">Web</a> · <a href="https://apps.apple.com/app/talli/id6782366555">iPhone, Mac and Apple Watch</a> · <a href="https://github.com/nulljosh/talli/releases/latest/download/Talli.apk">Android</a> · <a href="https://github.com/nulljosh/talli/releases/latest/download/Talli-linux.deb">Linux</a> · <a href="https://github.com/nulljosh/talli/releases/latest">Mac download</a></p>

<p align="center">
  <img src="docs/ios.gif" height="420" alt="The iPhone app: the next payment, benefits, messages and paydays, in light and dark">
  <img src="docs/mac.gif" height="420" alt="The Mac app: the same screens in one window">
</p>

Talli reads BC Self-Serve for you. **Home** is your next payment and what it is made of. **Status** is your benefits, with tools to find more. **Messages** is every ministry letter in one list. **Settings** is the rest. The pictures use a made-up account.

## Run it

```bash
npm install && npm start    # http://localhost:3000
npm test
```

The Apple apps are in `ios/` and `macos/`: run `xcodegen`, then open the project. There is a terminal version too: `npm link`, then `talli`.

## How it works

<img src="architecture.svg" width="720" alt="The iPhone, Mac, Watch and web apps read one API on a Cloudflare Worker, which signs in to BC My Self Serve and keeps a cache in Workers KV">

[Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Whitepaper](docs/WHITEPAPER.md) · [Brand](https://talli.jaybulb.com/brand) · [Roadmap](roadmap.md) · [Contributing](.github/CONTRIBUTING.md) · [Security](.github/SECURITY.md)

Apache License 2.0. Copyright 2026 Joshua Trommel.

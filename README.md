# sec-filings-agent-ui

A desktop frontend (Electron + React 19 + TypeScript, styled with Radix Themes) over the `sec_filings`
Python engine. It explores the open-source FinanceBench dataset (badging questions in the engine's curated
starter set), presents a capabilities catalog for the `edgartools` library, and browses live SEC filings
against data.sec.gov. All external HTTP runs in the Electron main process behind a typed `window.api` IPC
bridge; secrets are stored encrypted on disk and never reach the renderer.

## Recommended IDE Setup

- [VSCode](https://code.visualstudio.com/) + [ESLint](https://marketplace.visualstudio.com/items?itemName=dbaeumer.vscode-eslint) + [Prettier](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode)

## Project Setup

### Install

```bash
$ npm install
```

### Development

```bash
$ npm run dev
```

### Build

```bash
# For windows
$ npm run build:win

# For macOS
$ npm run build:mac

# For Linux
$ npm run build:linux
```

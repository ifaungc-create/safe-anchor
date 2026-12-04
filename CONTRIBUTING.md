# Contributing to Safe Anchor

Thank you for wanting to help. Safe Anchor is a safety app for young people ages 13 and up, so every change is held to a high bar.

## Before you start

- Open an issue first to describe the change, unless it is a small fix such as a typo or a broken link.
- Security or privacy problems: do not open an issue. Follow SECURITY.md.

## Rules every change must follow

- No accounts, ads, trackers, analytics or requests to other sites.
- Nothing sent to C4I or any server. Locations and going-out plans are never saved.
- Every new screen and message in both English and Spanish.
- Phone numbers, hotlines and laws only from their official sources, with the source named in the pull request.
- Safety and medical guidance (for example overdose signs) must come from official public health sources and will be reviewed by C4I before it is merged.
- Must pass WCAG 2.1 Level AA (the end-to-end tests run an accessibility check).

## Tests

```
cd tools
npm install
node server.js ../app 8790
node test/unit.mjs ../app
node test/e2e.js
```

All tests must pass. See README.md for the iPhone and Android apps.

## License

By contributing, you agree that your contribution is licensed under the Apache License 2.0, the same license as the project. The Safe Anchor name and logo are not part of that license (see TRADEMARKS.md).

C4I Veteran Services Corp decides what is merged and released.

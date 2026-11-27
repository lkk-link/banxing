# Third-party components

## Web Awesome Core 3.14.0

Used for accessible icon-button tooltips. Loaded from the local application package; no CDN is used.

- Source: https://github.com/shoelace-style/webawesome
- Documentation: https://webawesome.com/docs/components/tooltip/
- License: MIT. The full copyright and permission notice is included at `node_modules/@awesome.me/webawesome/LICENSE.md` (or the package's LICENSE file).
- Only the tooltip entry and its transitive modules are loaded. Paid/pro components are not used.

## Noto Serif SC / Banxing Titles

The local heading font is a renamed, fixed-label subset of Noto Serif SC, instantiated at weight 600. It is distributed under the SIL Open Font License 1.1. The full copyright and license are included in `ui/fonts/OFL.txt`; upstream provenance and the rebuild procedure are in `ui/fonts/README.md`. User content uses installed system fonts. No fonts are requested from a CDN.

## Other runtime dependencies

The application also uses Electron, Hugging Face Transformers, Mammoth, PDF.js, SQL.js, SheetJS, JSZip and xmldom. Their original license and notice files remain included with the distributed dependencies. Exact versions and package integrity are recorded in `package-lock.json` in the source project. This notice does not replace those upstream licenses.

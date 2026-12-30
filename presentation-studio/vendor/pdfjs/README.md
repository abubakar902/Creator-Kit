# PDF.js local vendor

The rebuilt Presentation Studio uses the Mozilla PDF.js generic browser build (pdfjs-dist 3.2.146) and its matching worker. Both files are served from this repository; PDF content is processed in the browser and is not uploaded to an API or external service.

- `pdf.min.js`: PDF.js browser library.
- `pdf.worker.min.js`: matching local parsing/rendering worker.
- `LICENSE`: Apache License 2.0.
- PDF loading sets `isEvalSupported: false` to disable dynamic font evaluation for untrusted documents.

The importer renders every PDF page to a local PNG for visual fidelity. Extractable text is also kept as a separate, initially hidden editable layer. Scanned pages remain visually preserved; OCR is not provided.

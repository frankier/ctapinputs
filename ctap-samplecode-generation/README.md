# CTAP pipeline designer

Adapted from CTAP's sample code generator at e3b391b. The operation catalogue and
linear/branch editing model now produce a ctapinputs v1 JSON design. Start with
`npm ci && npm start`. Run `npm test` and `npm run build` for the static bundle.

The initial two-case example runs with the bundled Python reference backend.
Edit measurement metadata and shared CTAP configuration under Dataset and
configuration. Add calls in execution order and enter their arguments as JSON.
A child runs once per selected parent checkpoint. Download the design, then run
`ctapinputs resolve ctap-job.design.json -o ctap-job.json`.

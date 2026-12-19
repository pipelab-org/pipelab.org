# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}

Verify a JSONL Pipelock receipt chain, a v3 receipt stream, or a compatible gzip-tar Audit Packet in your browser. The tool does not upload the supplied file or text. Standalone pretty-printed receipts from `pipelock demo` do not open here; check those with `pipelock verify-receipt`.

Ran Pipelock yourself? Your chain is the `evidence-proxy.run.<id>-0.jsonl` file in your `recorder` folder, and your public key is `keys/flight-recorder-signing.key.pub`. See [Verify a receipt from your own run](/learn/verify-a-receipt/#your-own-run).

Supply the operator's public key to verify the records against that key. Without a pinned key, the result is internal consistency only: it can verify records against their embedded signer key but cannot establish who controls that key.

Verification checks the supplied records for signatures, integrity, and order. Receipt v3 also reports completeness, and an incomplete, end-unproven, or unknown v3 result is not shown as valid. The page takes one file. When a stream continues in a later file after a restart, check the whole history with `pipelock verify-receipt`. For a legacy chain, the page checks only the signed action receipts; run `pipelock verify-receipt` to check the rest of the file. A passing result does not prove records are complete, that every action crossed Pipelock, or that an operator was honest.

- [See the signed evidence model](/agent-evidence/)
- [Read the Agent Evidence Levels spec](https://github.com/pipelab-org/agent-evidence-levels)
- [Get standalone verifier instructions](/learn/verify-a-receipt/)

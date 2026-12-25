{{- /* Text version of the evidence page, from the same front matter and control map as the web page. */ -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with .Description }}
Description: {{ . }}
{{- end }}
Updated: {{ .Lastmod.Format "2006-01-02" }}

{{ .Params.lead }}

## What this proves

{{ .Params.proves }}

## What it doesn't prove

{{ .Params.limits }}

## AIUC-1 control coverage

Reviewed against the AIUC-1 {{ site.Data.aiuc1_mapping.aiuc_version }} text. The mapping shows evidence Pipelock can supply for traffic it mediates. The evidence alone cannot establish that a deployment meets a requirement or that it is certified.
{{ range site.Data.aiuc1_mapping.groups }}
### {{ .label }}

{{ .lede }}
{{ range .rows }}
- **{{ .id }} {{ .name }}.**{{ with .capability }} Pipelock capability: {{ . }}{{ end }}{{ with .artifact }} Evidence artifact: {{ . }}{{ end }} Limit: {{ .limit }}
{{- end }}
{{ end }}
## Check the reference capture

Download [the capture and key](/evidence/reference-capture/reference-capture-2026-08-31.zip), unzip it into a folder named `capture`, and run this from the folder above it:

```bash
pipelock verify-receipt --key ./capture/receipt-key.pub.txt ./capture/evidence-proxy-0.jsonl
```

The command reports `VALID PREFIX, END UNPROVEN`. The supplied records verify, but this check cannot establish where the chain ends.

- [Verify the reference capture in your browser](/agent-evidence/#verify)
- [Technical review packet (PDF)](/evidence/pipelock-aiuc1-evidence-packet.pdf)
- [Verify your own receipt](/verify/)
- [How verification works](/learn/verify-a-receipt/)

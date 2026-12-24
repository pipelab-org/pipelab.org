{{- /* Text version of install.html. scripts/mirror-parity.mjs fails the site audit if a step or command on the HTML page is missing here. */ -}}
{{- $version := site.Params.pipelock_version -}}
{{- $fence := "```" -}}
# {{ .Title }}

{{- with .OutputFormats.Get "html" }}
Canonical URL: {{ .Permalink }}
{{- end }}
{{- with (partial "fact-text.html" .Description) }}
Description: {{ . }}
{{- end }}
{{- with .Params.subtitle }}
Subtitle: {{ . }}
{{- end }}
{{- if isset .Params "lastmod" }}
Updated: {{ .Lastmod.Format "2006-01-02" }}
{{- end }}

Current release: [v{{ $version }}](https://github.com/pipelab-org/pipelock/releases/tag/v{{ $version }}). Apache-2.0 core; Enterprise features under ELv2. Signed releases with checksums and provenance. Fail-closed defaults on mediated paths.

## Install methods

### Binary

Download it from the [v{{ $version }} release](https://github.com/pipelab-org/pipelock/releases/tag/v{{ $version }}). Under Assets, choose `pipelock_{{ $version }}_linux_amd64.tar.gz` for most Linux PCs. If `uname -m` prints `aarch64`, use `linux_arm64` instead. Mac archives use `darwin_arm64` (Apple silicon) or `darwin_amd64` (Intel). Windows uses a ZIP. Choose `pipelock` to make receipts. The separate `pipelock-verifier` checks existing evidence.

For the Linux trial, open a terminal in the download folder. Use the filename you downloaded. These commands put Pipelock in a fresh folder for this terminal only.

{{ $fence }}bash
trial=$(mktemp -d) &&
tar -xzf pipelock_{{ $version }}_linux_amd64.tar.gz -C "$trial" pipelock &&
export PATH="$trial:$PATH" &&
pipelock --version
{{ $fence }}

Check for `{{ $version }}` before continuing in this terminal. If a command fails, stop here and check the filename and folder.
{{ range (partial "install/methods.html" (dict)) }}
### {{ .label }}
{{ with .note }}
{{ . }}
{{ end }}
{{ $fence }}bash
{{ .command }}
{{ $fence }}
{{ end }}
## From install to your own signed receipt

Use a local Pipelock binary and curl on Linux. Docker and Helm alone won't put the command in your terminal. Run `mkdir my-first-receipt && cd my-first-receipt` in the same terminal. If the folder already exists, choose a new name. You'll make a signing key, send one harmless request through Pipelock, and check the signed receipt it wrote. No agent needed yet.

### 1. Make a config and a signing key

{{ $fence }}bash
pipelock init --output ./pipelock.yaml --no-auditor
{{ $fence }}

Writes `pipelock.yaml` and a `keys` folder here. Receipts go in a `recorder` folder once Pipelock runs. `--no-auditor` skips a background check timer a trial folder doesn't need.

Closed the terminal after step 1? Repeat the Binary commands in your download folder. In that same terminal, return to the folder with `pipelock.yaml` and `keys` and continue at step 2. Skip `init` so you keep your config and keys.

### 2. Send one harmless request

Start Pipelock and wait for `pipelock started`:

{{ $fence }}bash
pipelock run --config ./pipelock.yaml
{{ $fence }}

Then fetch example.com through it from a second terminal:

{{ $fence }}bash
curl "http://127.0.0.1:8888/fetch?url=https://example.com/"
{{ $fence }}

The reply includes `"blocked":false`. Then press Ctrl+C in the first terminal and wait for `Pipelock stopped.`, which seals the record. If port 8888 is taken, add `--listen 127.0.0.1:8899` to the first command and use 8899 in the second.

### 3. Verify your own receipt

{{ $fence }}bash
pipelock verify-receipt --chain ./recorder --whole-recorder --key ./keys/flight-recorder-signing.key.pub
{{ $fence }}

Checks every signed record against the public key your own `init` made. The signatures and seals check out if you see `CHAIN VALID` and `Seal: sealed` for each run, then `RESTART CONTINUITY OK`, with no `FAILED` or `INCOMPLETE` line. `echo $?` right after prints `0`. [Check that your report lists the example.com request](/learn/verify-a-receipt/#your-own-run).

### 4. Put it in front of your agent

{{ $fence }}bash
pipelock claude setup
{{ $fence }}

For ongoing use, install Pipelock in a permanent location first. For Claude Code, this adds a Pipelock hook that checks tool calls before they run. Hook checks don't write receipts. Receipts come from traffic sent through the proxy or a wrapped MCP server.

## Client guides

- [Claude Code](/learn/claude-code-security/)
- [Cursor](/learn/cursor-integration/)
- [Codex CLI](/learn/codex-cli-integration/)
- [MCP proxy](/learn/mcp-proxy/)

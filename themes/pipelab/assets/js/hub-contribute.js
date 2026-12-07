const form = document.querySelector("#hub-draft");
const field = id => document.getElementById(id);
const query = new URLSearchParams(location.search);
field("topic").value = (query.get("listing") || "").slice(0,160);
const listingPath = query.get("path");
const knownListings = new Set(JSON.parse(form.dataset.listings));
if (!knownListings.has(listingPath)) field("kind").value = "New rule";
function showChoice(event) {
  const links = document.querySelectorAll(".contribution-choices a");
  const selected = Array.from(links).find(link => link.hash === location.hash);
  for (const link of links) {
    document.querySelector(link.hash).hidden = link !== selected;
    if (link === selected) link.setAttribute("aria-current","location");
    else link.removeAttribute("aria-current");
  }
  if (selected && event) {
    const heading = document.querySelector(selected.hash + " h2");
    heading.tabIndex = -1;
    heading.focus();
  }
}
for (const button of document.querySelectorAll("#hub-draft button, #working-draft button")) button.disabled = false;
showChoice();
window.addEventListener("hashchange",showChoice);
function validateDraft(form) {
  for (const input of form.querySelectorAll("input[required], textarea[required]")) {
    if (!input.value.trim()) {
      input.setCustomValidity("Enter an example or description.");
      input.reportValidity();
      input.setCustomValidity("");
      return false;
    }
  }
  return true;
}
form.addEventListener("submit", event => {
  event.preventDefault();
  if (!validateDraft(form)) return;
  const topic = field("topic").value.trim().replace(/[!-/:-@\[-`{-~]/g, "\\$&");
  const listing = knownListings.has(listingPath)
    ? `[${topic}](https://pipelab.org${listingPath})`
    : topic;
  const literalBlock = value => value.replace(/^/gm, "    ");
  const draft = [
    `**Rule or listing:** ${listing}  \n**Report type:** ${field("kind").value}`,
    "## Expected behavior",
    literalBlock(field("expected").value),
    "## Synthetic example",
    literalBlock(field("sample").value),
  ].join("\n\n");
  const status = field("draft-state");
  if (event.submitter?.value === "download") {
    downloadDraft(draft, "hub-rule-draft.txt");
    status.textContent = "Draft prepared for download.";
    return;
  }
  const issue = new URL("https://github.com/pipelab-org/pipelock-rules/issues/new");
  issue.searchParams.set("template", field("kind").value === "New rule" ? "new_rule.md" : "bug_report.md");
  issue.searchParams.set("title", field("kind").value + ": " + field("topic").value.trim());
  issue.searchParams.set("body", draft);
  // Keep long examples intact in the downloadable draft.
  if (issue.href.length > 7500) {
    status.textContent = "This report is too long for a prefilled link. Download the draft and paste it into a new GitHub issue.";
    return;
  }
  window.open(issue.href, "_blank", "noopener,noreferrer");
  status.textContent = "If GitHub did not open, download the draft and use the issues link below.";

});
field("working-draft").addEventListener("submit", event => {
  event.preventDefault();
  if (!validateDraft(event.currentTarget)) return;
  const parts = ["Rule name",field("rule-name").value,"Rule YAML",field("rule-source").value,"Should catch",field("match").value,"Should allow",field("pass").value];
  downloadDraft(parts.join("\n\n"),"working-rule-draft.txt");
  field("working-status").textContent = "Draft saved for download. Follow the submission instructions below to request review.";
});
function downloadDraft(draft, filename) {
  const href = URL.createObjectURL(new Blob([draft],{type:"text/plain;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href),1000);
}

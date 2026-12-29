# Lumina

**Own your website. Ship without a framework tax.**

Lumina is a small, Apache-licensed toolkit to scaffold, check, and build fast static sites without a runtime framework, dependencies, trackers, or a hosted builder. It is useful for portfolios, local-business sites and documentation. The first release is deliberately small: stable fundamentals before an ecosystem.

## Try it (Node.js 20+)

```sh
git clone https://github.com/AI-slh11/lumina.git
cd lumina
npm test
node bin/lumina.js init ../my-site --title "My Studio"
node bin/lumina.js check ../my-site
node bin/lumina.js build ../my-site
```

Serve `../my-site/dist` with a static web server, e.g. `python -m http.server 8080 --directory ../my-site/dist`, and open http://localhost:8080. Deploy the dist directory to a static host at the origin root. This package is not yet published to a registry. You can locally install/link it with `npm link` if desired, then run `lumina` directly.

## Features

- Two responsive semantic HTML pages and an editable CSS token system, with keyboard focus, skip link, fluid type, dark theme and reduced-motion styles.
- Local validation of common markup, basic missing image alt attributes, duplicate IDs, local asset and fragment targets and file-size budgets.
- Build only passes if no errors are reported; output copies your static public files. An existing output directory is never overwritten.
- Zero third-party runtime dependencies, deterministic reports, machine-readable JSON and tests using Node's built-in runner.

## CLI

|Command|Purpose|
|---|---|
|`lumina init my-site --title "My Studio"`|Create a new starter directory|
|`lumina check my-site`|Inspect static files locally|
|`lumina check my-site --json`|Machine-readable report|
|`lumina check my-site --max-bytes 500000`|Warn when a file exceeds a budget|
|`lumina build my-site`|Validate and copy public/ to dist/|

Errors exit with code 1; warnings do not fail the build. `public/` must be an actual directory, with no symbolic links. Rebuilds require an explicit removal or rename of an old dist/ directory.

## Libraries and scope

This is a static-site toolkit, not a fully featured web framework or deployment service. The checker is lightweight and heuristic-driven, **not** an HTML parser, WCAG conformance test or security scanner. Fragment checks resolve same-page and local cross-page `#fragment` links against `id` attributes in local HTML files (percent-encoded fragments are decoded, an empty fragment always passes, and external links are never followed). It does not execute scripts, validate external URLs, check `srcset`, legacy `<a name>` anchors, fragments inside non-HTML files such as SVG, or evaluate dynamic DOM behavior. Always test your actual website on real devices, with assistive technology where relevant, before publication. Never serve secrets from public/.

## Developer API

```js
import {initSite, auditSite, buildSite} from '@ai-slh11/lumina';
const site = await initSite('./my-site', {title:'My Studio'});
const report = await auditSite(site, {maxBytes:500000});
if (!report.errors) await buildSite(site);
```

## Contribute

We welcome real user reports, accessibility improvements and tests. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](ROADMAP.md). Do not submit generated filler or purely cosmetic changes to inflate contribution counts; focus on improvements that benefit downstream users.

## License

Apache-2.0. See [LICENSE](LICENSE).

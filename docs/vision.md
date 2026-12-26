# Your first commit should be a user-facing feature

Imagine giving a coding agent a product brief tonight. By morning you should be reviewing the user's workflow, the product's visual language and the consequences of the user's decisions. The agent should inherit a working application with a clear place to put each of those decisions.

## The product boundary

A customer portal, a dispatch console and a design editor can share navigation, request handling, accessibility practices and release safeguards. They need different layouts, vocabulary, shortcuts and rules for losing work. A shared dashboard, account hierarchy or design system would push those choices into every future product.

Use this foundation where the primary experience is sustained interaction in a JavaScript-capable browser. Choose document delivery separately for search, social previews or an essential action that must survive disabled scripts. A public calculator can belong to a marketing page. A private editor with no authentication can still belong here.

## How to decide what to build

* A capability earns its place by removing recurring technical work or preventing a failure with a visible consequence. A reference product can demonstrate a need before a customer asks for it.
* Prefer the smallest useful integration of a maintained library. Preserve direct access when a product's semantics differ.
* Every planned capability needs an adopter and evidence that omitting it carries no runtime cost. A demonstration that happens to omit it proves only the second half.
* Copy the source once and own it. Teams choose when to adopt later fixes and carry their regression tests with them. No central runtime, registry or update service is required.

The strongest adoption test is replacing the sample with a visually and functionally unrelated product. The shared foundation should stay intact. See the [roadmap](roadmap.md) for what has been built.

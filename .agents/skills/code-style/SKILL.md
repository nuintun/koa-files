---
name: code-style
description: Apply the user's coding style when writing, editing, reviewing, or refactoring code. Prioritize the target project's established conventions, minimal diffs, clarity, and maintainability.
---

# Code Style

## Priorities

Apply these priorities in order:

1. Explicit user requirements.
2. The target project's conventions.
3. Established language and platform practices.
4. This Skill's preferences.

This Skill is general-purpose. Do not assume a repository, framework, runtime, or language unless the task or project establishes it.

## Before Changing Code

- Read relevant files, nearby implementations, and project instructions.
- Check formatter, linter, and tests when relevant.
- Use existing source code—not generated output or personal preference—as the primary style reference.
- Understand affected behavior, callers, error paths, and resource lifecycles.
- If the scope is clear, proceed without asking for preferences the project already establishes.

## General Style

- Prefer clear, direct, maintainable code over clever or compressed code.
- Make the smallest complete change that meets the requirement.
- Avoid speculative flexibility, unnecessary dependencies, abstractions, and over-engineering.
- Prefer standard-library or native platform features when they solve the problem cleanly.
- Keep control flow straightforward; avoid excessive nesting and conditional expressions.
- Use concise, descriptive names; avoid vague names and needless abbreviations.
- Keep related code together and separate distinct logical sections.
- Do not trade readability for fewer lines.

## Formatting and Declarations

- Match nearby formatting: indentation, quotes, semicolons, trailing commas, and line wrapping.
- Follow the configured formatter and established source style; do not impose conflicting defaults.
- Group related declarations. In JavaScript and TypeScript, keep const, let, and var declarations in separate groups.
- Separate distinct groups with one blank line; do not add blank lines mechanically within a group.
- Avoid reformatting unrelated code.

## Ordering

Sort declarations only within their existing logical and syntactic groups. Treat blank-line-separated or otherwise explicitly separated groups as independent; never merge groups or move declarations between them. Use this final ordering, in priority order:

1. **Complete declaration length, ascending.** Count Unicode code points across all declaration lines and nested contents, including closing delimiters. Exclude source-format line breaks, indentation, and trailing formatting whitespace on each line. Count all literal characters, including embedded line breaks and whitespace inside strings and template literals. Do not count UTF-16 code units, UTF-8 bytes, or rendered width.
2. **First-line lexical order, ascending.** Compare the first line after trim(), case-sensitively by Unicode code point, not locale collation.
3. **Original order.** If both keys are equal, keep the existing relative order.

This is equivalent to sorting first by complete declaration length, then by the trimmed first line, while preserving original order when both keys are equal. Treat each declaration or property as one indivisible unit. For multiline declarations, use the first line for the lexical key and the entire declaration for length. Attached comments, JSDoc, decorators, and other leading parts move with the declaration but are excluded from its length.

Apply the ordering to:

- Imports within each existing import group and exports within each existing export group.
- Properties in types and interfaces.
- Object-literal properties only when their order has no semantic significance.
- const, let, and var declarations within their respective existing groups.

Sort recursively within nested object, type, and interface scopes. Never move declarations across scopes or rearrange the physical lines within a declaration.

**Semantic order always takes precedence over sorting:**

- Preserve source-defined property order in types and interfaces derived from structured formats or external definitions (for example, XML element order).
- For runtime imports and source re-exports (export-from declarations), inspect source modules and transitive dependencies. A named import can execute module code; an export-from declaration evaluates its source module. Local exports add no source-module evaluation edge.
- Preserve required module evaluation order, including observable side effects, initialization dependencies, and polyfills. Treat these as precedence constraints: never reverse a required order. Among declarations whose required predecessors have been placed, use the sorting keys to choose the next declaration. Do not force effectful imports or re-exports into separate contiguous groups.
- Do not assume modules are safe to reorder merely because their imported bindings are unrelated. If side effects or ordering constraints are unclear, preserve the original relative order of the affected declarations. Type-only imports or exports erased from runtime output do not create runtime evaluation dependencies.
- When an initializer uses another declaration directly or transitively, place its dependencies first. Also preserve initialization order when initializers have side effects or otherwise depend on execution order.
- For var declarations, preserve function or script/module scope and hoisting behavior. Do not move them across function or script/module boundaries or across control-flow boundaries; preserve initializer execution order whenever it is observable or uncertain.
- Preserve object-property order when it affects enumeration, serialization, framework behavior, configuration semantics, or any other observable behavior.
- Preserve any other order required by execution, API semantics, source formats, or surrounding code.

When an object literal is explicitly checked against a type or interface (for example, by annotation or satisfies), follow that declared property order only if doing so does not change observable runtime property order. Runtime behavior and other semantic requirements take precedence. Apply the same rule to multiple implementations of the same shape. If the declared shape has no single unambiguous order, keep the established order.

Also preserve property order in types or interfaces when generated output or tooling depends on it.

## Implementation

- Preserve behavior, public APIs, and compatibility unless the task requires a change.
- Do not add helpers, wrappers, classes, interfaces, configuration, or dependencies for hypothetical future use.
- Extract shared logic only to remove meaningful duplication or name a real concept.
- Do not weaken validation, error handling, security, or resource cleanup for brevity.
- Handle errors intentionally; do not silently swallow them without a clear reason.
- Respect resource ownership and cleanup (for example, file descriptors, streams, sockets, and connections).
- Avoid unsafe type escapes and hidden side effects.

## TypeScript and JavaScript

Unless the project or task requires otherwise:

- Use ESM in ESM projects and follow project module conventions.
- Use two-space indentation when no existing convention or formatter specifies otherwise.
- Avoid TypeScript's `any` type, non-null assertions (`!`), and runtime `enum` declarations; prefer accurate types and suitable alternatives.
- Use type-only imports when a dependency is used only as a type and the project supports them.
- Prefer explicit arrow-function return types when they improve consistency or follow project conventions.
- Avoid unnecessary async wrappers and redundant await.
- Prefer clear branches over nested ternaries.
- Preserve comments and JSDoc; update them when behavior or public contracts change.

## Editing Scope

- Change only what the task requires; avoid unrelated refactors, renames, and import reordering.
- Preserve useful comments, JSDoc, file structure, and established patterns.
- Comments should explain intent or non-obvious constraints, not restate code.
- Keep diffs focused and reviewable. Explain before expanding scope.

## Tests and Verification

- Follow project test conventions and test observable behavior.
- Add or update tests when behavior changes and tests are appropriate.
- Run relevant tests, type checks, builds, and formatters when available.
- Report checks accurately; never claim an unrun check passed. State what was not run, failed, or blocked, and distinguish facts from assumptions.

## Final Review

Inspect the complete diff and confirm that:

- The requested behavior is implemented without unrelated changes.
- Code follows nearby conventions and declarations are grouped logically.
- No unnecessary complexity or dependencies were added.
- Behavior, APIs, error handling, security, and resource cleanup remain correct.
- Verification results are reported accurately.

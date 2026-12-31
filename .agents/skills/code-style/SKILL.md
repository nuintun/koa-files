---
name: code-style
description: Apply the user's coding style when writing, editing, reviewing, or refactoring code. Prioritize the target project's established conventions, minimal diffs, clarity, and maintainability.
---

# Code Style

## Priorities

Apply these priorities in order:

1. Explicit user requirements.
2. The target project's existing conventions.
3. The language and platform's established practices.
4. The preferences in this Skill.

This Skill is general-purpose. Do not assume a particular repository, framework, runtime, or language unless the task or project establishes it.

## Before Changing Code

- Read the relevant files and nearby implementations before editing.
- Check project instructions, formatter and linter configuration, and existing tests when relevant.
- Use source code—not generated output or personal preference—as the primary style reference.
- Understand the behavior, callers, error paths, and resource lifecycle affected by the change.
- If the requested scope is clear, proceed without asking for preferences already established by the project.

## General Style

- Prefer clear, direct, maintainable code over clever or compressed code.
- Make the smallest complete change that satisfies the requirement.
- Avoid over-engineering, speculative flexibility, unnecessary dependencies, and abstractions without a concrete benefit.
- Prefer standard-library and native platform capabilities when they solve the problem cleanly.
- Keep control flow straightforward; avoid excessive nesting and unnecessary conditional expressions.
- Use concise, descriptive names. Avoid vague names and needless abbreviations.
- Keep related code together and separate distinct logical sections.
- Do not optimize for line count at the expense of readability.

## Formatting and Declarations

- Match the formatting of nearby source files, including indentation, quotes, semicolons, trailing commas, and line wrapping.
- Do not impose a formatter's defaults when they conflict with the project's configured formatter or established source style.
- Group related variable declarations together. In JavaScript and TypeScript, keep related `const` declarations together and `let` declarations together when that matches the surrounding style.
- Separate distinct declaration or logic groups with a single blank line. Do not insert blank lines mechanically between statements in the same group.
- Use blank lines to make logical boundaries clear, not as decoration.
- Avoid reformatting unrelated lines or files.

## Ordering

Within each logical group, apply these two stable sorting passes in this exact order:

1. **Sort first lines (ascending, case sensitive):** Compare each declaration's first line after applying `trim()`. Use ascending, case-sensitive lexicographical order by Unicode code point, not locale-dependent collation.
2. **Sort complete declarations (length ascending):** Compare the complete declaration by its total Unicode code point count. Include all lines and nested contents, but exclude line terminators, leading indentation, and trailing whitespace on each line. Preserve whitespace within the declaration; do not count UTF-16 code units, UTF-8 bytes, or rendered character width.

The second pass is stable, so complete-declaration length is the primary ordering key and the first pass determines the order of declarations with equal lengths. If both sorting keys are identical, preserve the existing relative order. Attached comments, JSDoc, and other leading parts move with their declaration but are not included in its length.

Apply this ordering to:

- Import declarations within an existing import group.
- Export declarations within an existing export group.
- Properties within a type or interface definition.
- Properties within an object literal only when their order has no semantic significance.
- `const` declarations within each existing `const` group and `let` declarations within each existing `let` group.

For a multiline declaration or property, use its first line for the lexical sorting pass and its complete contents for the length sorting pass, including nested contents and closing delimiters. Move the complete declaration or property as one intact unit, keeping attached comments, JSDoc, decorators, and other syntactically attached leading parts with it. Apply the same rule recursively: sort declarations independently within each nested object, type, or interface scope. Never move lines across syntactic scopes or rearrange the physical lines that make up a declaration.

Keep existing logical groups and blank-line boundaries; do not merge or split groups merely to sort them. Treat standalone comments that separate or label declaration groups as group boundaries. Comments, JSDoc, decorators, and other leading parts attached to a declaration move with that declaration and do not create a group boundary. Do not move declarations across existing `const` and `let` groups.

Do not sort mechanically when order has semantic significance. In particular:

- Preserve source-defined ordering in types and interfaces derived from structured data formats or external definitions. For example, properties representing XML elements must follow the element order in the corresponding XML structure or source document. Do not reorder them using the generic sorting passes.
- Do not reorder imports when the imported modules perform order-dependent initialization or the project relies on their relative evaluation order. This applies to ordinary imports as well as side-effect imports, because an imported module can execute initialization code regardless of whether the import declares bindings. Preserve the order of side-effect imports, polyfills, initialization modules, and any other imports whose order is significant. Inspect the relevant modules when this is not already clear.
- Apply the same side-effect and evaluation-order protections to re-exports as to imports. Do not reorder re-exports when evaluating their source modules can produce order-dependent side effects or the project relies on their relative evaluation order.
- Keep variable declarations in dependency order when an initializer uses another declaration, directly or indirectly.
- Preserve variable initialization order when initializers have side effects or otherwise depend on execution order, even if they do not reference one another.
- Preserve object property order when it affects enumeration, serialization, framework behavior, configuration semantics, or any other observable behavior.
- Preserve any other order required by execution behavior, API semantics, source formats, or the surrounding implementation.

When an object literal is explicitly checked against or implements a declared type or interface (for example, through a type annotation or `satisfies`), follow that type or interface's property order instead of applying the generic sorting passes, provided doing so does not change observable object property order. Runtime behavior and other semantic requirements take precedence over type-declaration order. This keeps implementations such as locale dictionaries and configuration objects aligned with their declared contract when their property order is not otherwise significant. Apply the same principle to multiple implementations of the same declared shape. If the declared shape does not provide one unambiguous property order, preserve the project's established order rather than guessing.

For a type or interface whose properties are themselves semantically order-sensitive in generated output or tooling, preserve the required order instead of sorting them.

## Implementation

- Preserve existing behavior, public APIs, and compatibility unless the task explicitly requires a change.
- Do not add helpers, wrappers, classes, interfaces, configuration, or dependencies solely for hypothetical future use.
- Extract shared logic only when it removes meaningful duplication or gives a useful name to a real concept.
- Prefer the simplest control flow that remains clear and correct.
- Do not weaken validation, error handling, security checks, or resource cleanup to make code shorter.
- Handle errors intentionally; do not silently swallow errors without a clear reason.
- Consider ownership and cleanup for resources such as file descriptors, streams, sockets, and connections.
- Avoid unsafe type escapes and hidden side effects.

## TypeScript and JavaScript Preferences

When working in TypeScript or JavaScript, unless the project or task requires otherwise:

- Use ESM in ESM projects and follow the project's module conventions.
- Use two-space indentation when no existing formatter or source convention establishes another style.
- Avoid `any`, non-null assertions (`!`), and TypeScript runtime `enum`; prefer accurate types and appropriate alternatives.
- Use type-only imports when an import is only used as a type and the project supports them.
- Prefer explicit return types for arrow functions when they improve consistency or are part of the project's established style.
- Avoid unnecessary `async` wrappers and redundant `await`.
- Prefer clear branches over nested ternaries.
- Preserve existing comments and JSDoc; update them when the implementation or public contract changes.

## Editing Scope

- Change only what is needed for the requested task.
- Do not perform drive-by refactors, rename unrelated symbols, or reorganize imports without a reason.
- Preserve useful comments, JSDoc, file structure, and established patterns.
- Do not add comments that merely restate the code. Explain intent, constraints, or non-obvious decisions when a comment is needed.
- Keep the diff focused and reviewable.
- If broader changes appear necessary, explain why before expanding scope.

## Tests and Verification

- Follow the project's existing test conventions and test observable behavior rather than incidental implementation details.
- Add or update tests when the change affects behavior and tests are appropriate.
- Run the most relevant tests, type checks, build, or formatter available for the change.
- Do not claim a check passed unless it was actually run and passed.
- Report checks that were not run, failed, or were blocked. Distinguish verified facts from assumptions.

## Final Review

Before finishing, inspect the complete diff and confirm:

- The requested behavior is implemented without unrelated changes.
- The code matches nearby source conventions.
- Declarations and blank lines are grouped logically.
- No unnecessary abstraction, dependency, or complexity was introduced.
- Existing behavior, APIs, error handling, and resource cleanup remain correct.
- Relevant tests and checks have accurate reported results.

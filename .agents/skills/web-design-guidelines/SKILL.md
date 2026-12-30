---
name: web-design-guidelines
description: Audit frontend code and rendered interfaces for usability, accessibility, responsive behavior, interaction quality, and consistency with web interface best practices.
---

# Web design guidelines

When asked to review a UI or frontend:
1. Read the project's relevant components, styles, routing, and existing design tokens before making recommendations.
2. Review the rendered interface when browser access is available; otherwise clearly label findings as static code review.
3. Report concrete findings with file and line references where possible.
4. Prioritize keyboard access, visible focus, semantic links and buttons, accessible labels, touch targets, zoom, responsive layouts, and recovery paths.
5. Check loading, empty, error, and success states; avoid relying on color alone to communicate status.
6. Verify that links use navigation semantics, destructive actions require confirmation or undo, and async updates are announced accessibly.
7. Respect reduced-motion preferences and avoid unnecessary animation or broad `transition: all`.
8. Check mobile and desktop breakpoints and prevent unintended overflow.
9. Do not make broad changes before describing the highest-impact findings; preserve existing behavior.

## Output
Use severity (critical/high/medium/low), file:line, observed issue, user impact, and a concrete fix. Separate verified findings from assumptions.

## Source
Guideline source: https://github.com/vercel-labs/web-interface-guidelines
Skill source: https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines
The upstream skill pins its rules snapshot and requires reading its bundled reference file. This adapted version summarizes the workflow; it does not claim to contain the full upstream rule catalogue.

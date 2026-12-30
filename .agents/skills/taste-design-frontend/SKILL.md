---
name: taste-design-frontend
description: Use for art direction, distinctive frontend design, website and dashboard redesigns, and critique of generic-looking interfaces. Apply only when the task involves visual design or frontend implementation.
---

# Taste-led frontend design

## Purpose
Produce distinctive, brief-led interfaces rather than generic template-like UI. Treat the user's brand, language, audience, existing product behavior, accessibility needs, and technical stack as constraints.

## Before designing
1. Identify the product, audience, primary user task, and desired action.
2. For an existing product, inspect the current interface and preserve working behavior, information architecture, and established identity unless the user requests otherwise.
3. Establish a concise visual direction: composition, typography, palette, density, imagery, and interaction character.
4. Review a small number of relevant peer products for patterns, but do not copy a competitor's identity or assets.
5. Avoid defaulting to repeated card grids, excessive pills, decorative badges, gratuitous gradients/glows, tiny uppercase labels, or oversized empty hero areas.

## Build principles
- Make the primary value and next action clear immediately.
- Use a deliberate hierarchy and consistent spacing scale.
- Design all important states: loading, empty, error, success, disabled, focus, and hover.
- Make responsive layouts intentional at phone, laptop, and wide-screen sizes.
- Use original or properly licensed assets; preserve attribution where required.
- Do not invent product claims, metrics, functionality, or successful test results.
- For dashboards, prioritize task completion, readable data, clear units, and meaningful evidence over marketing-style decoration.

## Review
Check at minimum:
- hierarchy, alignment, spacing, contrast, typography, and content density;
- keyboard navigation, visible focus, accessible names, and touch target size;
- responsive behavior and horizontal overflow;
- whether the main action works and whether users can recover from errors.

For existing pages, capture a baseline before edits and compare after edits. Report findings and unresolved gaps. Do not claim a browser test unless a browser was actually run.

## Source
Inspired by the MIT-licensed Taste Skill project: https://github.com/Leonxlnx/taste-skill
Upstream includes scripts and a Stop hook. This adapted skill intentionally does not install or execute upstream hooks/scripts; use the upstream repository if its complete toolchain is explicitly needed.

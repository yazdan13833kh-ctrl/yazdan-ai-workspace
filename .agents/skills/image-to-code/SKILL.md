---
name: image-to-code
description: Translate a user-provided or explicitly requested visual reference into responsive frontend code while preserving behavior, semantics, and accessibility.
---

# Image to code

## Trigger
Use only when the user supplies a reference image or explicitly asks for image/mockup generation or image-to-code work. Do not generate images merely because this skill is present.

## Workflow
1. Inspect the source image and identify viewport, page structure, hierarchy, typography, colors, spacing, imagery, and visible interaction states.
2. Separate observable facts from uncertain details. Do not invent hidden behavior.
3. If the user explicitly requests a new visual reference and image generation is appropriate, generate it before implementation; otherwise use the supplied image as the reference.
4. Build semantic, responsive components in the project's existing framework and styling system.
5. Use real text and controls rather than embedding interface text inside images.
6. Match layout and visual hierarchy while improving keyboard access, focus, contrast, touch targets, and responsive behavior.
7. Compare the implementation with the reference at matching viewport sizes; iterate on the largest differences first.
8. Test main interactions and report what was actually tested.

## RTL and Persian
For Persian interfaces, explicitly verify RTL direction, mixed Persian/Latin text, numerals, date formatting, form alignment, navigation order, and responsive behavior.

## Limits
A screenshot cannot reveal backend behavior, data models, permissions, or every responsive state. Ask for source or clarify only when those unknowns materially block implementation.

## Source
Inspired by the MIT-licensed image-to-code skill: https://github.com/Leonxlnx/imagegen-skills/tree/main/skills/image-to-code

# Design

Direction: editorial, quiet, one signature. The portrait redrawn in
contribution squares is the memorable element; everything else is plain
text on GitHub's own surface. Mode: Read / Experience (Impeccable).

## Tokens

Golden Luxe, pinned by the owner. The brief wins over pattern warnings.

| Token | Dark | Light |
| --- | --- | --- |
| ground | `#200E01` | `#EDE7C7` |
| ink | `#EDE7C7` | `#200E01` |
| muted | `#C9B98F` | `#6E4A26` |
| accent (gold) | `#C9A227` | `#8B0000` |
| squares, empty to full | `#2E1408` `#5B0202` `#8B0000` `#C9A227` `#EDE7C7` | `#E3D9B4` `#D9C98F` `#C9A227` `#8B0000` `#5B0202` |

Type: Fraunces for the name only. Public Sans for the one sentence.
Everything below the hero is GitHub's own markdown type. Two families max.

## Rules

Distilled from Impeccable, Anthropic's frontend-design, Hallmark,
Taste Skill and UI/UX Pro Max. Applied to this surface:

1. One idea, spent in one place: the square portrait. No second effect.
2. No card kit. No identical rounded cards, no card inside a card.
3. Nothing GitHub already shows: no project cards (pinned repos do
   that), no stats towers, no contribution graph or streak (native).
4. No terminal cosplay. No `$ ls ~/stack`, no fake shell headings.
5. No logo wall. Tools are one line of text.
6. No eyebrow labels, no tracked capitals, no middle-dot meta strings,
   no arrows glued to links, no emoji as icons.
7. No invented metrics. Numbers come from GitHub itself or not at all.
8. Motion is orchestrated, not scattered: the portrait builds in a
   ripple, a light sweep crosses it, the gold rule draws, sections
   rise in stagger. After the entrance, one slow shimmer wave crosses
   the portrait every seven seconds. Nothing else loops. The resting
   state is the finished design; `prefers-reduced-motion` shows it still.
9. About 80 words on the first screen. Plain copy, active voice,
   sentence case.
10. Contrast at least 4.5:1 for text. Alt text on the hero image.
11. Equal left and right edges. Left-aligned text, one column.
12. Every colour and font through the tokens above. No new hex values
    without adding them here first.

## Skills used

Install in your coding tool, not in this repo:

```bash
npx impeccable install
npx skills add nutlope/hallmark -g
npx skills add https://github.com/Leonxlnx/taste-skill --skill "design-taste-frontend"
# Claude Code: /plugin install frontend-design@claude-plugins-official
# UI/UX Pro Max: https://github.com/nextlevelbuilder/ui-ux-pro-max-skill
```

Sources: pbakaus/impeccable (Apache-2.0), anthropics/skills
frontend-design, Nutlope/hallmark, Leonxlnx/taste-skill,
nextlevelbuilder/ui-ux-pro-max-skill.

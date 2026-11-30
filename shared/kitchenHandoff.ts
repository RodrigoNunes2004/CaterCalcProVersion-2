function unique(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.trim()).filter(Boolean)));
}

export function extractDietaryNotes(
  sources: Array<{ label: string; text: string | null | undefined }>
): string[] {
  const notes: string[] = [];
  const patterns: Array<{ key: string; regex: RegExp }> = [
    { key: "Gluten-Free", regex: /\b(gluten[\s-]?free|gf\b|coeliac|celiac)\b/i },
    { key: "Dairy-Free", regex: /\b(dairy[\s-]?free|df\b|lactose[\s-]?free)\b/i },
    { key: "Nut-Free", regex: /\b(nut[\s-]?free|peanut[\s-]?free|tree[\s-]?nut[\s-]?free)\b/i },
    { key: "Vegan", regex: /\bvegan\b/i },
    { key: "Vegetarian", regex: /\bvegetarian\b/i },
    { key: "Halal", regex: /\bhalal\b/i },
    { key: "Kosher", regex: /\bkosher\b/i },
    { key: "Shellfish-Free", regex: /\bshellfish[\s-]?free\b/i },
    { key: "Egg-Free", regex: /\begg[\s-]?free\b/i },
    { key: "Soy-Free", regex: /\bsoy[\s-]?free\b/i },
    { key: "Sesame-Free", regex: /\bsesame[\s-]?free\b/i },
  ];

  for (const source of sources) {
    const text = String(source.text || "").trim();
    if (!text) continue;
    for (const p of patterns) {
      if (p.regex.test(text)) {
        notes.push(`${source.label}: ${p.key}`);
      }
    }
  }

  return unique(notes);
}

const SYSTEM =
  'Tu es un rédacteur culinaire. Tu réponds en français, sans introduction ni commentaire.';

/** Takes the content of a `recipe.created` event */
export function buildPrompt(recipe: {
  ingredients: string[];
  steps: string[];
  title: string;
}) {
  const details = [
    `Recette : ${recipe.title}`,
    `Ingrédients : ${recipe.ingredients.join(', ')}`,
    `Étapes : ${recipe.steps.join(' / ')}`,
  ].join('\n');

  return {
    prompt: `Rédige une description appétissante de cette recette, en deux phrases maximum.\n\n${details}`,
    system: SYSTEM,
  };
}

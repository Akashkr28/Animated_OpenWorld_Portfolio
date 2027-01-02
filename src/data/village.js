// The project village, and any project with a place of its own. Each entry gives one a building and somebody to talk to,
// in place of its kiosk.
// All the words and links come from the project's own entry in portfolio.js, found by `id`.
//
// To add the next one: write an entry here, and if it needs a new kind of building, give that a plan in PLANS
// (game/world/layout.js) and a model in MODELS (game/zones/village/models.js). Nothing else needs touching: the path to
// its door, the cleared ground, the lamp, collisions, the prompt and the conversation all follow from this.
//
// `plot` is where it stands on the half circle, from 0 at the left to 3 at the right as you arrive. A project with a `zone`
// stands at that zone's `site` instead. `asks` renames the choices in its conversation.
export const village = [
  {
    id: 'shopfloor-sentinel',
    plot: 2,
    model: 'factory',
    keeper: { role: 'Safety guard', body: '#f0a81c', trim: '#27406e', wears: ['helmet', 'clipboard'] },
  },
  {
    id: 'resume-tailor',
    plot: 3,
    model: 'tailor',
    keeper: { role: 'Tailor', body: '#1763a8', trim: '#f0bf4c', wears: ['glasses', 'tape', 'pincushion', 'clipboard'] },
  },
  {
    id: 'kaanha',
    model: 'travel',
    keeper: { role: 'Travel guide', body: '#f08a2c', trim: '#0e3b3c', wears: ['cap', 'scarf', 'clipboard'] },
    asks: { how: 'How it was built', demo: 'Visit website' },
  },
]
export const homeOf = (id) => village.find((v) => v.id === id)

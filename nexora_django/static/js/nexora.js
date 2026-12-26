// NEXORA ES6+ storefront helper (API client for Django REST Framework backend)
export const NexoraAPI = {
  base: "/api/v1",
  async searchSuggestions(query) {
    if (!query || query.trim().length < 2) return { results: [], categories: [] };
    const res = await fetch(`${this.base}/catalog/products/suggestions/?q=${encodeURIComponent(query)}`);
    return res.ok ? res.json() : { results: [], categories: [] };
  },
  async addToCart(productId, variantId = null, quantity = 1) {
    const res = await fetch(`${this.base}/cart/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": getCsrfToken() },
      body: JSON.stringify({ product: productId, variant: variantId, quantity }),
    });
    return res.json();
  },
};

function getCsrfToken() {
  const match = document.cookie.match(/csrftoken=([^;]+)/);
  return match ? match[1] : "";
}

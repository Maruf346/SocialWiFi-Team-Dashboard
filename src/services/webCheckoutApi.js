import { apiRequest } from './apiClient'

export const webCheckoutApi = {
  getWebPlans(options = {}) {
    return apiRequest('/api/v1/subscription/web-plans/', {
      signal: options.signal,
    })
  },

  validateCoupon(payload) {
    return apiRequest('/api/v1/subscription/coupons/validate/', {
      method: 'POST',
      body: payload,
    })
  },

  createCheckoutSession(payload, token) {
    return apiRequest('/api/v1/subscription/web-checkout/', {
      method: 'POST',
      token,
      body: payload,
    })
  },

  confirmCheckout(sessionId) {
    return apiRequest('/api/v1/subscription/web-checkout/confirm/', {
      method: 'POST',
      body: { session_id: sessionId },
    })
  },

  confirmDummyCheckout(sessionId) {
    return apiRequest('/api/v1/subscription/web-checkout/confirm-test/', {
      method: 'POST',
      body: { session_id: sessionId },
    })
  },
}


import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { CheckCircle2, Tag, ShieldCheck, ArrowLeft } from 'lucide-react'
import { Icons } from '../../assets/Images'
import { useAuth } from '../../context/useAuth'
import { webCheckoutApi } from '../../services/webCheckoutApi'

const WebCheckout = ({ embedded = false }) => {
  const [searchParams] = useSearchParams()
  const { accessToken, user, isAuthenticated } = useAuth()

  const initialCode = (searchParams.get('code') || '').trim().toUpperCase()
  const initialStatus = searchParams.get('status') || ''
  const initialSessionId = (searchParams.get('session_id') || '').trim()

  const [plans, setPlans] = useState([])
  const [selectedPlanId, setSelectedPlanId] = useState(null)
  const [couponInput, setCouponInput] = useState(initialCode)
  const [appliedCoupon, setAppliedCoupon] = useState(null)
  const [couponError, setCouponError] = useState('')
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoadingPlans, setIsLoadingPlans] = useState(true)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [dummySession, setDummySession] = useState(null)
  const shouldConfirmSession =
    initialStatus === 'success' &&
    Boolean(initialSessionId) &&
    initialSessionId !== '{CHECKOUT_SESSION_ID}' &&
    !initialSessionId.startsWith('cs_dummy_')
  const [confirmState, setConfirmState] = useState({ status: 'idle', error: '' })
  const isConfirmingCheckout = shouldConfirmSession && confirmState.status === 'idle'
  const [completedMessage, setCompletedMessage] = useState(
    initialStatus === 'success' && !initialSessionId
      ? 'Payment completed! Your RightRoute subscription is being activated. You can now sign in to the RightRoute app and Team Dashboard with your email and password.'
      : ''
  )

  useEffect(() => {
    if (!shouldConfirmSession) {
      return undefined
    }

    let isActive = true

    webCheckoutApi
      .confirmCheckout(initialSessionId)
      .then(() => {
        if (!isActive) return
        setConfirmState({ status: 'done', error: '' })
        setCompletedMessage(
          'Payment completed and your subscription is now active! You can now sign in to the RightRoute app and view your active plan under Manage Plan.'
        )
      })
      .catch((err) => {
        if (!isActive) return
        setConfirmState({
          status: 'error',
          error: err.message || 'Payment succeeded, but we could not verify subscription activation yet.',
        })
      })

    return () => {
      isActive = false
    }
  }, [shouldConfirmSession, initialSessionId])

  useEffect(() => {
    const controller = new AbortController()
    const loadPlans = async () => {
      setIsLoadingPlans(true)
      try {
        const res = await webCheckoutApi.getWebPlans({ signal: controller.signal })
        const list = Array.isArray(res?.data) ? res.data : []
        setPlans(list)
        if (list.length > 0) {
          const defaultTeam = list.find((p) => p.plan_type === 'TEAM') || list[0]
          setSelectedPlanId(defaultTeam.id)
        }
      } catch (err) {
        if (err.name !== 'AbortError') {
          setError(err.message || 'Unable to load subscription plans.')
        }
      } finally {
        setIsLoadingPlans(false)
      }
    }
    loadPlans()
    return () => controller.abort()
  }, [])

  const selectedPlan = useMemo(
    () => plans.find((p) => p.id === selectedPlanId) || null,
    [plans, selectedPlanId]
  )

  // Re-validate coupon automatically when user changes plan if a code is typed
  const handleApplyCoupon = async (overrideCode) => {
    const codeToCheck = (overrideCode ?? couponInput).trim().toUpperCase()
    setCouponError('')
    setAppliedCoupon(null)
    if (!codeToCheck || !selectedPlanId) return

    setIsValidatingCoupon(true)
    try {
      const res = await webCheckoutApi.validateCoupon({
        code: codeToCheck,
        plan_id: selectedPlanId,
      })
      setAppliedCoupon(res?.data || null)
    } catch (err) {
      setCouponError(err.message || 'Invalid or ineligible coupon code.')
    } finally {
      setIsValidatingCoupon(false)
    }
  }

  useEffect(() => {
    if (!initialCode || !selectedPlanId) return
    const codeToCheck = initialCode.trim().toUpperCase()
    if (!codeToCheck) return

    let isActive = true
    webCheckoutApi
      .validateCoupon({
        code: codeToCheck,
        plan_id: selectedPlanId,
      })
      .then((res) => {
        if (!isActive) return
        setCouponError('')
        setAppliedCoupon(res?.data || null)
      })
      .catch((err) => {
        if (!isActive) return
        setAppliedCoupon(null)
        setCouponError(err.message || 'Invalid or ineligible coupon code.')
      })

    return () => {
      isActive = false
    }
  }, [initialCode, selectedPlanId])

  const handleSelectPlan = (planId) => {
    setSelectedPlanId(planId)
    setAppliedCoupon(null)
    setCouponError('')
    setDummySession(null)
  }

  const handleCheckout = async (event) => {
    event.preventDefault()
    if (!selectedPlan) return

    setError('')
    setIsSubmitting(true)
    setDummySession(null)

    try {
      const origin = window.location.origin
      const basePath = embedded ? '/dashboard/manage/checkout' : '/checkout'
      const payload = {
        plan_id: selectedPlan.id,
        coupon_code: appliedCoupon?.code || couponInput.trim().toUpperCase() || '',
        success_url: `${origin}${basePath}?status=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}${basePath}?status=cancelled`,
      }

      if (!isAuthenticated) {
        if (!email.trim() || !password) {
          setError('Please enter your email and password to link your RightRoute account.')
          setIsSubmitting(false)
          return
        }
        payload.email = email.trim()
        payload.password = password
      }

      const res = await webCheckoutApi.createCheckoutSession(payload, accessToken)
      const data = res?.data || {}

      if (data.mode === 'stripe' && data.checkout_url) {
        window.location.href = data.checkout_url
        return
      }

      // Dummy Stripe mode fallback when live Stripe keys are not yet bound
      setDummySession(data)
    } catch (err) {
      setError(err.message || 'Unable to start web checkout.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfirmDummyPayment = async () => {
    if (!dummySession?.session_id) return
    setIsSubmitting(true)
    setError('')
    try {
      await webCheckoutApi.confirmDummyCheckout(dummySession.session_id)
      setCompletedMessage(
        'Test subscription activated successfully! You can now sign in to the RightRoute mobile app and Team Dashboard with your email and password.'
      )
      setDummySession(null)
    } catch (err) {
      setError(err.message || 'Unable to complete test payment.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const displayOriginal = appliedCoupon?.original_price || (selectedPlan ? Number(selectedPlan.price).toFixed(2) : '0.00')
  const displayDiscount = appliedCoupon?.discount_amount || '0.00'
  const displayFinal = appliedCoupon?.final_price || displayOriginal

  const content = (
    <div className={embedded ? 'px-2 py-2 text-[#444] md:px-10 md:py-4' : 'mx-auto w-full max-w-4xl px-4 py-8 text-[#444]'}>
      {!embedded && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <img src={Icons.authMainLogo} alt="RightRoute" className="h-auto w-36 object-contain" />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-white underline underline-offset-4 hover:text-[#ff823d]"
          >
            <ArrowLeft size={14} /> Back to Team Login
          </Link>
        </div>
      )}

      <div className="rounded-lg border border-[#d4d4d4] bg-white p-6 shadow-md">
        <div className="mb-6 border-b border-[#eee] pb-4">
          <h1 className="text-xl font-bold text-[#1B235E] md:text-2xl">
            Web Subscription &amp; Coupon Checkout
          </h1>
          <p className="mt-1 text-xs text-[#666]">
            Select a plan, apply your promotional coupon code, and pay via Stripe. Your login works automatically in the RightRoute mobile app with no store paywall.
          </p>
        </div>

        {isConfirmingCheckout && (
          <div className="mb-6 rounded-md border border-blue-200 bg-blue-50 p-4 text-xs text-blue-800">
            Activating your RightRoute subscription...
          </div>
        )}

        {completedMessage && (
          <div className="mb-6 flex items-start gap-3 rounded-md border border-green-300 bg-green-50 p-4 text-sm text-green-800">
            <CheckCircle2 className="mt-0.5 shrink-0 text-green-600" size={18} />
            <div>
              <p className="font-semibold">Subscription Activated</p>
              <p className="mt-1 text-xs">{completedMessage}</p>
              {embedded && (
                <Link
                  to="/dashboard/manage/plan"
                  className="mt-2 inline-block text-xs font-bold text-[#1B235E] underline underline-offset-2"
                >
                  View Manage Plan
                </Link>
              )}
            </div>
          </div>
        )}

        {initialStatus === 'cancelled' && (
          <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
            Checkout was cancelled. You can adjust your plan or coupon code and try again below.
          </div>
        )}

        {(error || confirmState.error) && (
          <div className="mb-5 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {error || confirmState.error}
          </div>
        )}

        <form onSubmit={handleCheckout} className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          {/* Left: Plan Selection & Account Info */}
          <div className="space-y-5">
            <div>
              <h2 className="mb-2.5 text-sm font-bold uppercase tracking-wide text-[#1B235E]">
                1. Choose Your Plan
              </h2>

              {isLoadingPlans ? (
                <p className="text-xs text-[#777]">Loading available plans...</p>
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {plans.map((plan) => {
                    const isSelected = plan.id === selectedPlanId
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => handleSelectPlan(plan.id)}
                        className={`rounded-md border p-3 text-left transition cursor-pointer ${
                          isSelected
                            ? 'border-[#ff823d] bg-[#fff5ee] ring-1 ring-[#ff823d]'
                            : 'border-[#dcdcdc] bg-[#fafafa] hover:border-[#bbb]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-[#1B235E]">
                            {plan.plan_type}
                          </span>
                          <span className="text-sm font-extrabold text-[#ff823d]">
                            ${Number(plan.price).toFixed(2)}/{plan.billing_type === 'YEARLY' ? 'yr' : 'mo'}
                          </span>
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#222]">{plan.name}</p>
                        {plan.plan_type === 'TEAM' && (
                          <p className="mt-0.5 text-[11px] text-[#666]">
                            Up to {plan.team_limit} drivers + Team Dashboard
                          </p>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {!isAuthenticated ? (
              <div className="rounded-md border border-[#e0e0e0] bg-[#f9f9f9] p-4">
                <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1B235E]">
                  2. RightRoute Account Credentials
                </h2>
                <p className="mb-3 text-[11px] text-[#666]">
                  Enter a new email &amp; password (or your existing RightRoute account credentials) to link this subscription.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#333]">Email</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@company.com"
                      className="h-9 w-full rounded border border-[#ccc] bg-white px-2.5 text-xs outline-none focus:border-[#ff823d]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-[#333]">Password</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create or enter password"
                      className="h-9 w-full rounded border border-[#ccc] bg-white px-2.5 text-xs outline-none focus:border-[#ff823d]"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-md border border-[#e0e0e0] bg-[#f9f9f9] p-3 text-xs text-[#555]">
                Purchasing for authenticated account: <strong className="text-[#1B235E]">{user?.email}</strong>
              </div>
            )}
          </div>

          {/* Right: Coupon Code & Order Summary */}
          <div className="flex flex-col justify-between rounded-md border border-[#d4d4d4] bg-[#f6f7fa] p-4">
            <div className="space-y-4">
              <div>
                <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-[#1B235E]">
                  <Tag size={15} className="text-[#ff823d]" /> Coupon / Promo Code
                </h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="ENTER CODE"
                    className="h-9 flex-1 rounded border border-[#ccc] bg-white px-2.5 text-xs font-semibold uppercase outline-none focus:border-[#ff823d]"
                  />
                  <button
                    type="button"
                    onClick={() => handleApplyCoupon()}
                    disabled={isValidatingCoupon || !couponInput.trim() || !selectedPlanId}
                    className="h-9 rounded bg-[#1B235E] px-4 text-xs font-semibold text-white hover:bg-[#141b4b] disabled:opacity-50 cursor-pointer"
                  >
                    {isValidatingCoupon ? '...' : 'APPLY'}
                  </button>
                </div>
                {couponError && <p className="mt-1.5 text-[11px] text-red-600">{couponError}</p>}
                {appliedCoupon && (
                  <p className="mt-1.5 text-[11px] font-semibold text-green-700">
                    Applied {appliedCoupon.code}: {appliedCoupon.discount_amount_label} ({appliedCoupon.discount_period})
                  </p>
                )}
              </div>

              <div className="border-t border-[#ddd] pt-3 text-xs space-y-2">
                <div className="flex justify-between text-[#555]">
                  <span>Plan:</span>
                  <span className="font-semibold text-[#222]">{selectedPlan?.name || '-'}</span>
                </div>
                <div className="flex justify-between text-[#555]">
                  <span>Subtotal:</span>
                  <span>${displayOriginal}</span>
                </div>
                {appliedCoupon && (
                  <div className="flex justify-between font-semibold text-green-700">
                    <span>Discount ({appliedCoupon.code}):</span>
                    <span>-${displayDiscount}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#ddd] pt-2 text-base font-bold text-[#1B235E]">
                  <span>Total Due:</span>
                  <span>${displayFinal}</span>
                </div>
              </div>
            </div>

            <div className="mt-6 space-y-3">
              {dummySession ? (
                <div className="rounded border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  <p className="font-semibold">Stripe Dummy Key Active</p>
                  <p className="mt-1">
                    Session <code>{dummySession.session_id}</code> created. Click below to simulate payment completion in test mode.
                  </p>
                  <button
                    type="button"
                    onClick={handleConfirmDummyPayment}
                    disabled={isSubmitting}
                    className="mt-2.5 w-full rounded bg-green-700 py-2 text-xs font-semibold text-white hover:bg-green-800 cursor-pointer"
                  >
                    {isSubmitting ? 'ACTIVATING...' : 'COMPLETE TEST PAYMENT'}
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  disabled={isSubmitting || !selectedPlan}
                  className="w-full rounded bg-[#ff823d] py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:brightness-95 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'PROCESSING...' : 'PROCEED TO STRIPE CHECKOUT'}
                </button>
              )}

              <p className="flex items-center justify-center gap-1 text-[11px] text-[#777]">
                <ShieldCheck size={13} /> Secured web billing via Stripe
              </p>
            </div>
          </div>
        </form>
      </div>
    </div>
  )

  if (embedded) return content

  return (
    <div
      className="min-h-screen bg-black bg-cover bg-center"
      style={{ backgroundImage: `url(${Icons.authBg})` }}
    >
      {content}
    </div>
  )
}

export default WebCheckout


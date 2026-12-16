import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CalendarDays } from "lucide-react";
import svgPaths from "../imports/svg-pry7uv8zg5";
import imgVerified from "figma:asset/52e672056319f396f2b1bf45a03eee134d6b47d8.png";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Calendar } from "./ui/calendar";
import { Button } from "./ui/button";
import { Checkbox } from "./ui/checkbox";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { cn } from "./ui/utils";
import { testimonials } from "../data/testimonials";
import { BUSINESS_INFO } from "../seo/site";
import { CarouselPauseButton, prefersReducedMotion } from "./sections/CarouselPauseButton";

// Exact SMS opt-in language shown beside the consent checkbox. Exported because the same
// string is transmitted with the booking and stored as the consent record, so what the
// customer agreed to is provably what they were shown. The legal name interpolates from
// BUSINESS_INFO so it can never drift from the footer, Terms, Privacy, or the JSON-LD.
//
// Scope is deliberately TRANSACTIONAL (messages about this appointment). That is what
// makes a required checkbox lawful. Consent to MARKETING messages may not be a condition
// of service, so marketing opt-in would need its own separate, optional checkbox.
export const SMS_CONSENT_TEXT = `By checking this box, I agree to receive text messages from ${BUSINESS_INFO.legalName} DBA ${BUSINESS_INFO.businessName} about my appointment at the phone number provided. Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP for help.`;

/**
 * Announce a completed booking to analytics.
 *
 * The Google Ads tag (AW-17367077872) is loaded THROUGH GTM (GTM-W7MW64K9), not directly,
 * so the primary signal is a dataLayer event. Build a GTM trigger on `booking_submitted`
 * and point the Ads conversion tag at it; that way the conversion can be wired or rewired
 * without a deploy, and no conversion label has to be hardcoded here.
 *
 * `VITE_ADS_SEND_TO` is an optional escape hatch for firing the conversion directly
 * instead. It holds the FULL send_to value, "AW-XXXXXXXXXX/LABEL", so the Ads account
 * is explicit here rather than hardcoded below; the conversion action may live on a
 * different account than the one GTM loads. Unset means no-op, same inert-seam
 * pattern as GHL_WEBHOOK_URL.
 *
 * Everything here is optional-chained and wrapped: analytics must never be able to break
 * a booking that already succeeded.
 */
function reportBookingConversion(source: string) {
  try {
    const w = window as typeof window & {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      oaiq?: (...args: unknown[]) => void;
    };

    w.dataLayer?.push({ event: "booking_submitted", booking_source: source });

    const sendTo = import.meta.env.VITE_ADS_SEND_TO;
    if (sendTo) {
      w.gtag?.("event", "conversion", { send_to: sendTo });
    }

    // OpenAI Pixel (bootstrapped in index.html <head>).
    w.oaiq?.("measure", "appointment_scheduled", { type: "customer_action" });
  } catch {
    // Analytics failures are never worth surfacing to a customer who just booked.
  }
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function isoToLocalDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map((x) => Number(x));
  return new Date(y, m - 1, d);
}

function dateToIso(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function formatDateDisplay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

function formatTime12h(time24: string): string {
  const hh = Number(time24.slice(0, 2));
  const mm = time24.slice(3, 5);
  const ampm = hh >= 12 ? "PM" : "AM";
  const hour12 = ((hh + 11) % 12) + 1;
  return `${hour12}:${mm} ${ampm}`;
}

function buildTimeSlots(): Array<{ value: string; label: string }> {
  const startMinutes = 8 * 60;
  const endMinutes = 20 * 60;
  const step = 15;
  const slots: Array<{ value: string; label: string }> = [];

  for (let mins = startMinutes; mins <= endMinutes; mins += step) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const value = `${pad2(h)}:${pad2(m)}`;
    slots.push({ value, label: formatTime12h(value) });
  }

  return slots;
}

// Shared brand look for every form control — heavy ink border, frosted-white
// well over the yellow panel, token radius/shadow, and a high-visibility yellow
// focus ring. Colors/radii/shadows all resolve from --gc-* tokens (globals.css);
// `rounded-[var(--radius-gc-card)]` is the arbitrary-token form so tailwind-merge
// dedupes it against each primitive's base `rounded-md`. Height is set per control.
const fieldShell =
  "border-2 border-gc-ink rounded-[var(--radius-gc-card)] bg-gc-frost text-gc-ink placeholder:text-gc-ink-75 shadow-gc-faq text-base md:text-sm focus-visible:border-gc-ink focus-visible:ring-gc-yellow focus-visible:ring-[3px] aria-invalid:focus-visible:border-destructive";

const labelClass =
  "text-gc-ink font-product-sans font-bold text-xs uppercase tracking-wide";

const errorClass =
  "text-gc-ink font-product-sans font-bold text-xs normal-case";

type FieldKey =
  | "name"
  | "email"
  | "phone"
  | "streetAddress"
  | "city"
  | "zipCode"
  | "preferredDate"
  | "preferredTime"
  | "smsConsent";

// Anchor that "Book" links target, e.g. /contact#book.
export const BOOKING_SECTION_ID = "book";

// DOM id of each field's control, in on-screen order: the first invalid one gets focus.
const FIELD_ELEMENT_IDS: Record<FieldKey, string> = {
  name: "booking-name",
  email: "booking-email",
  phone: "booking-phone",
  streetAddress: "booking-street",
  city: "booking-city",
  zipCode: "booking-zip",
  preferredDate: "booking-date",
  preferredTime: "booking-time",
  smsConsent: "booking-sms-consent",
};

export interface AppointmentBookingSectionProps {
  includeTestimonials?: boolean;
  /**
   * Where this booking came from. Rides along with the submission into the calendar
   * event, the CRM record, and the analytics event, so paid-channel leads can be told
   * apart from organic ones after the fact. Keep it a short lowercase slug.
   */
  source?: string;
}

export function AppointmentBookingSection({
  includeTestimonials = true,
  source = "website",
}: AppointmentBookingSectionProps) {
  const navigate = useNavigate();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [emailStatus, setEmailStatus] = useState<"sent" | "failed" | null>(
    null
  );
  const [isDateOpen, setIsDateOpen] = useState(false);
  // Kept out of formData (which is all strings) and never pre-checked.
  const [smsConsent, setSmsConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  // Shown in a panel above the submit button when the booking request fails.
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isCarouselPaused, setIsCarouselPaused] = useState(prefersReducedMotion);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    streetAddress: "",
    city: "",
    zipCode: "",
    message: "",
    preferredDate: "",
    preferredTime: "",
  });

  const selectedDate = useMemo(() => {
    if (!formData.preferredDate) return undefined;
    return isoToLocalDate(formData.preferredDate);
  }, [formData.preferredDate]);

  const timeSlots = useMemo(() => buildTimeSlots(), []);

  // react-router does not scroll to a URL hash, so a "Book" link lands here explicitly.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== `#${BOOKING_SECTION_ID}`) return;
    document.getElementById(BOOKING_SECTION_ID)?.scrollIntoView();
  }, [hash]);

  useEffect(() => {
    if (!includeTestimonials || isCarouselPaused) return;
    const interval = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % testimonials.length);
    }, 5000);
    return () => clearInterval(interval);
  }, [includeTestimonials, isCarouselPaused]);

  const resetForm = () => {
    setFormData({
      name: "",
      email: "",
      phone: "",
      streetAddress: "",
      city: "",
      zipCode: "",
      message: "",
      preferredDate: "",
      preferredTime: "",
    });
    setSmsConsent(false);
    setErrors({});
    setSubmitError(null);
    setSubmitSuccess(false);
    setEmailStatus(null);
  };

  // Toggling consent clears its error the same way updateField does for text inputs.
  const updateConsent = (checked: boolean) => {
    setSmsConsent(checked);
    setErrors((prev) => {
      if (!("smsConsent" in prev)) return prev;
      const next = { ...prev };
      delete next.smsConsent;
      return next;
    });
  };

  // Update one field and clear its error (if any) as the user corrects it.
  const updateField = (field: keyof typeof formData, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!(field in prev)) return prev;
      const next = { ...prev };
      delete next[field as FieldKey];
      return next;
    });
  };

  const validate = (): Partial<Record<FieldKey, string>> => {
    const next: Partial<Record<FieldKey, string>> = {};
    if (!formData.name.trim()) next.name = "Please enter your name.";
    if (!formData.email.trim())
      next.email = "Please enter your email address.";
    if (!formData.phone.trim())
      next.phone = "Please enter your phone number.";
    if (!formData.streetAddress.trim())
      next.streetAddress = "Please enter the service address.";
    if (!formData.city.trim()) next.city = "Please enter the city.";
    if (!/^\d{5}$/.test(formData.zipCode.trim()))
      next.zipCode = "Please enter a 5-digit zip code.";
    if (!formData.preferredDate)
      next.preferredDate = "Please choose a date.";
    if (!formData.preferredTime)
      next.preferredTime = "Please choose a time.";
    if (!smsConsent)
      next.smsConsent =
        "Please agree to receive text messages about your appointment.";
    return next;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    setSubmitError(null);

    const validationErrors = validate();
    const firstInvalid = (Object.keys(FIELD_ELEMENT_IDS) as FieldKey[]).find(
      (key) => key in validationErrors,
    );
    if (firstInvalid) {
      setErrors(validationErrors);
      document.getElementById(FIELD_ELEMENT_IDS[firstInvalid])?.focus();
      return;
    }

    setIsSubmitting(true);

    try {
      const response = await fetch("/api/booking/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formData.name,
          phone: formData.phone,
          email: formData.email,
          date: formData.preferredDate,
          time: formData.preferredTime,
          streetAddress: formData.streetAddress,
          city: formData.city,
          zipCode: formData.zipCode,
          message: formData.message,
          // Consent record: the flag, the exact wording shown, and when it was given.
          smsConsent,
          consentText: SMS_CONSENT_TEXT,
          consentTimestamp: new Date().toISOString(),
          source,
        }),
      });

      // A gateway or platform error can answer with HTML, so only JSON is parsed.
      const isJson = (response.headers.get("content-type") ?? "").includes(
        "application/json",
      );
      const data = isJson ? await response.json() : null;

      if (!response.ok || !data) {
        // The API's field messages are written for customers; anything else is not.
        const fieldMessages =
          data?.fields ? Object.values(data.fields).join(" ") : "";
        setSubmitError(
          fieldMessages || "We couldn't book your appointment online.",
        );
        return;
      }

      reportBookingConversion(source);

      // The Google Ads landing page gets a real conversion URL: navigate to the
      // thank-you page (the GTM Ads conversion tag fires on that path). Every other
      // placement keeps the in-place success state.
      if (source === "google-ads") {
        navigate("/free-quote/thank-you", {
          state: {
            emailStatus: data.emailStatus === "sent" ? "sent" : "delayed",
          },
        });
        return;
      }

      setSubmitSuccess(true);
      setEmailStatus(data.emailStatus || "sent");

      if (data.emailStatus === "sent") {
        toast.success("Booked! Added to calendar. Confirmation email sent.");
      } else {
        toast.success("Booked! Added to calendar. Email may be delayed.");
      }
    } catch {
      // Network failure: the request never reached the booking API.
      setSubmitError("We couldn't reach our booking system.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev + 1) % testimonials.length);
  };

  const goToSlide = (index: number) => {
    setCurrentSlide(index);
  };

  const requiredMark = <span aria-hidden="true">*</span>;

  return (
    <div
      id={BOOKING_SECTION_ID}
      className={
        includeTestimonials
          ? "bg-gc-yellow rounded-tl-[var(--radius-gc-xl)] rounded-tr-[var(--radius-gc-xl)] border-l-[3px] border-r-[3px] border-gc-ink relative font-product-sans uppercase"
          : "bg-gc-yellow rounded-[var(--radius-gc-xl)] border-x border-b border-t-0 border-gc-ink relative font-product-sans uppercase"
      }
    >
      <div
        className={
          includeTestimonials
            ? "bg-gc-frost border-2 border-gc-ink rounded-tl-[var(--radius-gc-lg)] rounded-tr-[var(--radius-gc-lg)] py-4 lg:py-5"
            : "bg-gc-frost border-2 border-gc-ink rounded-[var(--radius-gc-lg)] py-4 lg:py-5"
        }
      >
        <p className="font-product-sans text-base md:text-lg lg:text-2xl text-center text-gc-ink uppercase px-4 font-black">
          BOOK AN APPOINTMENT & GET A FREE INSPECTION TODAY
        </p>
      </div>

      {submitSuccess ? (
        <div className="px-4 lg:px-8 py-12 lg:py-16 text-center uppercase">
          <div className="max-w-md mx-auto">
            <div className="w-16 h-16 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-6">
              <svg
                className="w-8 h-8 text-white"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={3}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h3 className="font-product-sans font-black text-2xl text-gc-ink mb-3">
              Appointment Scheduled!
            </h3>
            <p className="font-product-sans text-gc-ink mb-2">
              ✅ Added to calendar
            </p>
            <p className="font-product-sans text-gc-ink mb-6">
              {emailStatus === "sent"
                ? "Confirmation email sent! We'll see you soon!"
                : "Email may be delayed, but your appointment is confirmed. We'll see you soon!"}
            </p>
            <Button type="button" variant="ink" size="cta" onClick={resetForm}>
              Book Another Appointment
            </Button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="px-4 lg:px-8 py-8 lg:py-12"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 lg:gap-6">
            {/* Name + Email */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-name" className={labelClass}>
                  Name {requiredMark}
                </Label>
                <Input
                  id="booking-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  value={formData.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.name}
                  aria-describedby={
                    errors.name ? "booking-name-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.name && "border-destructive"
                  )}
                />
                {errors.name && (
                  <p
                    id="booking-name-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.name}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-email" className={labelClass}>
                  Email Address {requiredMark}
                </Label>
                <Input
                  id="booking-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={formData.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.email}
                  aria-describedby={
                    errors.email ? "booking-email-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.email && "border-destructive"
                  )}
                />
                {errors.email && (
                  <p
                    id="booking-email-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.email}
                  </p>
                )}
              </div>
            </div>

            {/* Phone + Service Address */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-phone" className={labelClass}>
                  Phone Number {requiredMark}
                </Label>
                <Input
                  id="booking-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={formData.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.phone}
                  aria-describedby={
                    errors.phone ? "booking-phone-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.phone && "border-destructive"
                  )}
                />
                {errors.phone && (
                  <p
                    id="booking-phone-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.phone}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-street" className={labelClass}>
                  Service Address {requiredMark}
                </Label>
                <Input
                  id="booking-street"
                  name="streetAddress"
                  type="text"
                  autoComplete="street-address"
                  value={formData.streetAddress}
                  onChange={(e) => updateField("streetAddress", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.streetAddress}
                  aria-describedby={
                    errors.streetAddress ? "booking-street-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.streetAddress && "border-destructive"
                  )}
                />
                {errors.streetAddress && (
                  <p
                    id="booking-street-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.streetAddress}
                  </p>
                )}
              </div>
            </div>

            {/* City + Zip (state is always TX; the service area is DFW only) */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-city" className={labelClass}>
                  City {requiredMark}
                </Label>
                <Input
                  id="booking-city"
                  name="city"
                  type="text"
                  autoComplete="address-level2"
                  value={formData.city}
                  onChange={(e) => updateField("city", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.city}
                  aria-describedby={
                    errors.city ? "booking-city-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.city && "border-destructive"
                  )}
                />
                {errors.city && (
                  <p
                    id="booking-city-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.city}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-zip" className={labelClass}>
                  Zip Code {requiredMark}
                </Label>
                <Input
                  id="booking-zip"
                  name="zipCode"
                  type="text"
                  inputMode="numeric"
                  maxLength={5}
                  autoComplete="postal-code"
                  value={formData.zipCode}
                  onChange={(e) => updateField("zipCode", e.target.value)}
                  required
                  aria-required="true"
                  aria-invalid={!!errors.zipCode}
                  aria-describedby={
                    errors.zipCode ? "booking-zip-error" : undefined
                  }
                  disabled={isSubmitting}
                  className={cn(
                    fieldShell,
                    "h-12 px-4 normal-case",
                    errors.zipCode && "border-destructive"
                  )}
                />
                {errors.zipCode && (
                  <p
                    id="booking-zip-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.zipCode}
                  </p>
                )}
              </div>
            </div>

            {/* Date + Time */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-date" className={labelClass}>
                  Preferred Date {requiredMark}
                </Label>
                <Popover open={isDateOpen} onOpenChange={setIsDateOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      id="booking-date"
                      disabled={isSubmitting}
                      aria-required="true"
                      aria-invalid={!!errors.preferredDate}
                      aria-describedby={
                        errors.preferredDate
                          ? "booking-date-error"
                          : undefined
                      }
                      className={cn(
                        fieldShell,
                        "flex h-12 w-full items-center justify-between gap-3 px-4 text-left disabled:pointer-events-none disabled:opacity-50",
                        errors.preferredDate && "border-destructive"
                      )}
                    >
                      <span
                        className={
                          formData.preferredDate
                            ? "text-gc-ink"
                            : "text-gc-ink-75"
                        }
                      >
                        {formData.preferredDate
                          ? formatDateDisplay(formData.preferredDate)
                          : "Select a date"}
                      </span>
                      <CalendarDays className="size-4 text-gc-ink-75 shrink-0" />
                    </button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="w-auto max-w-[calc(100vw-2rem)] p-0"
                    sideOffset={8}
                  >
                    <Calendar
                      mode="single"
                      selected={selectedDate}
                      onSelect={(d) => {
                        if (!d) return;
                        updateField("preferredDate", dateToIso(d));
                        setIsDateOpen(false);
                      }}
                      disabled={(date) => {
                        const today = new Date();
                        today.setHours(0, 0, 0, 0);
                        const candidate = new Date(date);
                        candidate.setHours(0, 0, 0, 0);
                        return candidate < today;
                      }}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                {errors.preferredDate && (
                  <p
                    id="booking-date-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.preferredDate}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="booking-time" className={labelClass}>
                  Preferred Time {requiredMark}
                </Label>
                <Select
                  value={formData.preferredTime}
                  onValueChange={(v) => updateField("preferredTime", v)}
                  disabled={isSubmitting}
                >
                  <SelectTrigger
                    id="booking-time"
                    aria-required="true"
                    aria-invalid={!!errors.preferredTime}
                    aria-describedby={
                      errors.preferredTime
                        ? "booking-time-error"
                        : undefined
                    }
                    className={cn(
                      fieldShell,
                      "data-[size=default]:h-12 px-4 data-[placeholder]:text-gc-ink-75 [&>span]:text-gc-ink",
                      errors.preferredTime && "border-destructive"
                    )}
                  >
                    <SelectValue placeholder="Select a time" />
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    <SelectGroup>
                      {timeSlots.map((slot) => (
                        <SelectItem key={slot.value} value={slot.value}>
                          {slot.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {errors.preferredTime && (
                  <p
                    id="booking-time-error"
                    role="alert"
                    className={errorClass}
                  >
                    {errors.preferredTime}
                  </p>
                )}
              </div>
            </div>

            {/* Message: full-width row under the four field columns */}
            <div className="flex flex-col gap-1.5 sm:col-span-2 xl:col-span-4">
              <Label htmlFor="booking-message" className={labelClass}>
                Message
              </Label>
              <Textarea
                id="booking-message"
                name="message"
                value={formData.message}
                onChange={(e) => updateField("message", e.target.value)}
                rows={3}
                placeholder="Tell us about your garage door issue (optional)"
                disabled={isSubmitting}
                className={cn(
                  fieldShell,
                  "min-h-[96px] px-4 py-3 normal-case"
                )}
              />
            </div>
          </div>

          {/* SMS consent + submit.
              These live in a full-width footer row rather than inside the field grid so
              the consent language sits immediately BEFORE the submit control at every
              breakpoint. A block below the grid would land after the button on mobile,
              which is exactly where opt-in language must not be. */}
          <div className="mt-6 lg:mt-8 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between lg:gap-8">
            <div className="flex flex-col gap-1.5 lg:max-w-3xl">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="booking-sms-consent"
                  name="smsConsent"
                  checked={smsConsent}
                  onCheckedChange={(checked) => updateConsent(checked === true)}
                  disabled={isSubmitting}
                  aria-invalid={errors.smsConsent ? true : undefined}
                  aria-describedby={
                    errors.smsConsent ? "booking-sms-consent-error" : undefined
                  }
                  className="mt-0.5 size-5 shrink-0 border-2 border-gc-ink bg-gc-frost shadow-gc-faq data-[state=checked]:bg-gc-ink data-[state=checked]:border-gc-ink data-[state=checked]:text-gc-yellow focus-visible:border-gc-ink focus-visible:ring-gc-yellow focus-visible:ring-[3px]"
                />
                <Label
                  htmlFor="booking-sms-consent"
                  className="block select-text font-product-sans text-[12px] font-normal leading-snug normal-case text-gc-ink"
                >
                  {SMS_CONSENT_TEXT}{" "}
                  <Link
                    to="/terms"
                    className="font-bold underline underline-offset-2 hover:text-gc-ink-75"
                  >
                    Terms of Service
                  </Link>
                  {" and "}
                  <Link
                    to="/privacy"
                    className="font-bold underline underline-offset-2 hover:text-gc-ink-75"
                  >
                    Privacy Policy
                  </Link>
                  .
                </Label>
              </div>
              {errors.smsConsent && (
                <p
                  id="booking-sms-consent-error"
                  role="alert"
                  className={cn(errorClass, "pl-8")}
                >
                  {errors.smsConsent}
                </p>
              )}
            </div>

            {/* Submit */}
            <div className="flex flex-col items-center justify-center gap-4 lg:shrink-0">
              {submitError && (
                <div
                  role="alert"
                  className="w-full max-w-sm rounded-[var(--radius-gc-md)] border-2 border-gc-ink bg-white p-4 text-center normal-case"
                >
                  <p className="font-product-sans font-bold text-gc-ink">
                    {submitError} Please call us and we'll book it for you.
                  </p>
                  <a
                    href="tel:+18172560122"
                    className="mt-2 inline-block font-product-sans font-black text-lg text-gc-ink underline"
                  >
                    Call (817) 256-0122
                  </a>
                </div>
              )}
              <Button
                type="submit"
                variant="primary"
                size="cta"
                disabled={isSubmitting}
                className="w-full max-w-[208px]"
              >
                {isSubmitting ? (
                  <>
                    <svg className="animate-spin size-4" viewBox="0 0 24 24">
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                        fill="none"
                      />
                      <path
                        className="opacity-75"
                        fill="currentColor"
                        d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                      />
                    </svg>
                    BOOKING...
                  </>
                ) : (
                  "SUBMIT"
                )}
              </Button>
            </div>
          </div>

          <p className="font-product-sans font-black text-[12px] text-gc-ink mt-4">
            *REQUIRED
          </p>
        </form>
      )}

      {includeTestimonials && (
        <div className="bg-white border-[2px] border-gc-ink mx-0 mb-0">
          <div className="py-8 lg:py-12 px-4 lg:px-8 border-b-2 border-gc-ink">
            <div className="text-center mb-8">
              <div className="flex items-center justify-center gap-4 mb-6">
                <div className="h-[1.25px] w-20 md:w-40 lg:w-80 bg-gc-gray-500" />
                <img src={imgVerified} alt="Verified" className="w-8 h-8" />
                <div className="h-[1.25px] w-20 md:w-40 lg:w-80 bg-gc-gray-500" />
              </div>
              <h2 className="font-product-sans text-xl md:text-2xl text-gc-ink mb-1 uppercase">
                TAKE IT FROM OUR
              </h2>
              <h3 className="font-product-sans text-xl md:text-2xl text-gc-ink font-black uppercase">
                VALUED CUSTOMERS
              </h3>
            </div>

            <div className="relative max-w-4xl mx-auto">
              <div className="text-center mb-6">
                <p className="font-product-sans font-bold text-lg md:text-xl text-black mb-3 italic">
                  "{testimonials[currentSlide].quote}"
                </p>
                <p className="font-product-sans text-base md:text-lg text-black">
                  <span className="text-sm">--</span> {testimonials[currentSlide].author}
                </p>
              </div>

              <div className="overflow-hidden min-h-[100px] mb-6">
                <div className="text-center">
                  <p className="font-product-sans italic text-base md:text-lg lg:text-xl text-black leading-relaxed">
                    "{testimonials[currentSlide].fullReview}"
                  </p>
                </div>
              </div>

              <button
                onClick={nextSlide}
                className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-gc-ink outline-none transition-colors hover:text-gc-yellow focus-visible:ring-2 focus-visible:ring-gc-yellow focus-visible:ring-offset-2"
                aria-label="Next testimonial"
              >
                <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 25 25" aria-hidden="true">
                  <path d={svgPaths.p63ffa80} />
                </svg>
              </button>
            </div>

            <div className="flex items-center justify-center gap-1 mt-6">
              {testimonials.map((_, index) => (
                <button
                  key={index}
                  onClick={() => goToSlide(index)}
                  className="flex h-11 w-7 items-center justify-center rounded outline-none focus-visible:ring-2 focus-visible:ring-gc-yellow"
                  aria-label={`Go to testimonial ${index + 1}`}
                  aria-current={index === currentSlide ? "true" : undefined}
                >
                  <span
                    className={`block h-2.5 w-2.5 rounded-full transition-all ${
                      index === currentSlide
                        ? "bg-gc-ink"
                        : "bg-gc-ink opacity-20 hover:opacity-50"
                    }`}
                  />
                </button>
              ))}
              <CarouselPauseButton
                isPaused={isCarouselPaused}
                onToggle={() => setIsCarouselPaused((paused) => !paused)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

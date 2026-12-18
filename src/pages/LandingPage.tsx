import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ChefHat,
  Scale,
  Sparkles,
  TrendingUp,
  ClipboardList,
  Flame,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Clock,
  Laptop,
  Play,
  Phone,
  Mail,
  Check,
  Tag,
  Package,
  Gauge,
  Menu,
  X,
  SlidersHorizontal,
  Layers,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { usePlanAccess } from "@/hooks/usePlanAccess";
import PlanBadge from "@/components/PlanBadge";
import { getSupportEmail } from "@/lib/supportContact";
import CaterCalcLogo from "@/components/CaterCalcLogo";
import LandingWalkthroughVideo from "@/components/LandingWalkthroughVideo";

// High-resolution culinary and kitchen photography assets
import heroChefImg from "@/assets/images/catercalc_hero_chef_1789008654809.jpg";
import heroStocktakeBgImg from "@/assets/images/catercalc_stocktake_hero_1790413619202.jpg";
import stocktakeChefImg from "@/assets/images/catercalc_stocktake_chef_1789008677512.jpg";
import recipePlatingImg from "@/assets/images/catercalc_recipe_plating_1789008697176.jpg";
import posTerminalImg from "@/assets/images/catercalc_pos_terminal_1789008713495.jpg";

export default function LandingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { planTier, isLoading: planLoading } = usePlanAccess();
  const [stripeLoading, setStripeLoading] = useState(false);
  const [showPlanOptions, setShowPlanOptions] = useState(false);
  const [selectedPreviewVideo, setSelectedPreviewVideo] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Real Video Walkthrough Deck Data
  const walkthroughVideos = [
    {
      id: "overview",
      title: "Introducing CaterCalc Pro",
      category: "Platform Tour",
      badgeColor: "text-orange-400 bg-orange-950/70 border-orange-800/80",
      duration: "1:11 min",
      videoUrl: "/videos/video-01/catercalcpro-introducing-final-v3.mp4",
      poster: "/videos/video-01/catercalcpro-introducing-final-v3-poster.png",
      captionsUrl: "/videos/video-01/catercalcpro-introducing-final-v3.vtt",
      posterOnlyOnCard: true,
      autoPlayInModal: false,
      tagline: "Culinary operations, measured",
      description:
        "Bring your recipes, menus, events and business performance together in one place — from costing and menus to events, inventory, purchasing, and AI-assisted recipe drafts for professional review.",
      highlights: [
        "Recipes, menus, events and operations in one platform",
        "Food costing, scaling and informed menu pricing",
        "Inventory, prep lists and supplier purchasing connected",
      ],
    },
    {
      id: "recipe-costing",
      title: "Recipe Costing & Guest Scaling",
      category: "Recipe Costing",
      badgeColor: "text-emerald-400 bg-emerald-950/70 border-emerald-800/80",
      duration: "1:00 min",
      videoUrl: "/videos/video-02/catercalcpro-recipe-costing-review-v4.mp4",
      poster: "/videos/video-02/catercalcpro-recipe-costing-review-v4-poster.png",
      captionsUrl: "/videos/video-02/catercalcpro-recipe-costing-review-v4.vtt",
      posterOnlyOnCard: true,
      autoPlayInModal: false,
      tagline: "From ingredient batch costs to gala-menu margin",
      description:
        "Follow Angus Ribeye batch costing, guest scaling, and Premium Corporate Gala menu pricing insight — quoted revenue, food cost per guest, and gross margin using live Harbour & Flame demo data.",
      highlights: [
        "NZ$151.30 batch cost with scaling to service covers",
        "Five-dish gala menu with default menu batch total",
        "Summer Corporate Gala 2027 pricing insight (120 guests)",
      ],
    },
    {
      id: "tablet",
      title: "CaterCalcPro for Kitchen Tablets",
      category: "Kitchen Tablets",
      badgeColor: "text-blue-400 bg-blue-950/70 border-blue-800/80",
      duration: "0:37 min",
      videoUrl: "/videos/video-03/catercalcpro-kitchen-tablets-v7.mp4",
      poster: "/videos/video-03/catercalcpro-kitchen-tablets-v7-poster.png",
      captionsUrl: "/videos/video-03/catercalcpro-kitchen-tablets-v7.vtt",
      posterOnlyOnCard: true,
      autoPlayInModal: false,
      tagline: "Menu, scaled recipes, prep lists and stock on the line",
      description:
        "Walk through Summer Corporate Gala 2027 on a kitchen tablet: open the gala menu, scale Angus Ribeye to 120 portions, generate the prep list, and check Angus Ribeye on-hand inventory — real Harbour & Flame demo footage.",
      highlights: [
        "Event and Premium Corporate Gala menu on tablet",
        "Ribeye scaled to 120 with updated ingredient quantities",
        "Gala prep list and inventory on-hand in one flow",
      ],
    },
  ];

  // Dual-Background Hero Carousel State
  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const [billingInterval, setBillingInterval] = useState<"monthly" | "annual">("monthly");

  // Interactive demo state in Hero / Simulator
  const [demoGuests, setDemoGuests] = useState<number>(120);

  // Hero carousel slides (Restock-style dual background & left content sections)
  const heroSlides = [
    {
      id: 0,
      badgeText: "The Standard in Professional Food Service",
      badgeIcon: Flame,
      headlinePrefix: "The Secret Ingredient For",
      headlineFocus: "Restaurant Owners & Caterers.",
      description:
        "CaterCalc Pro is the precision culinary operating system that optimizes food cost, inventory stocktakes, edible portion yields, and multi-course event recipe scaling.",
      primaryCta: "Start 30-Day Free Trial",
      secondaryCta: "Try Interactive Scaler",
      secondaryTarget: "#demo",
      bgImage: heroChefImg,
      alt: "Master chef reviewing digital recipe costing and portion yields on kitchen tablet",
      kpis: [
        { label: "Margin Protection", value: "+14.8%" },
        { label: "Portion Scaling", value: "1-Click Live" },
        { label: "Cost Depletion", value: "Real-Time" },
      ],
    },
    {
      id: 1,
      badgeText: "Real-Time Tablet Speed & Offline Sync",
      badgeIcon: Package,
      headlinePrefix: "Simplified Inventories With",
      headlineFocus: "Real-Time POS & Count Sync.",
      description:
        "Cut walk-in cold room count times in half with location-based sheets, zero offline data loss, and automated actual vs. theoretical (AvT) food variance detection.",
      primaryCta: "Explore Inventory Suite",
      secondaryCta: "Watch Tablet Demo",
      secondaryTarget: "#showcase-inventory",
      bgImage: heroStocktakeBgImg,
      alt: "Pastry and sous chef auditing high-value culinary ingredients in luxury restaurant walk-in",
      kpis: [
        { label: "Walk-In Count Time", value: "< 15 Mins" },
        { label: "Cold Room Offline", value: "100% Zero-Loss" },
        { label: "AvT Variance Flags", value: "Automated" },
      ],
    },
  ];

  // Auto-progress loop for carousel (rotates every 10 seconds / 10000ms in an continuous loop)
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev === 0 ? 1 : 0));
    }, 10000);

    return () => clearInterval(timer);
  }, []);

  const handleGoToApp = () => {
    navigate(user ? "/" : "/login");
  };

  const handleStartStripeCheckout = async (selectedPlanTier: "starter" | "pro" | "ai" | "enterprise") => {
    try {
      setStripeLoading(true);
      const baseUrl = window.location.origin;
      const response = await fetch("/api/billing/create-checkout-session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          planTier: selectedPlanTier,
          successUrl: `${baseUrl}/${user ? "billing" : "register"}?billing=success&session_id={CHECKOUT_SESSION_ID}`,
          cancelUrl: `${baseUrl}/?billing=cancelled`,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const serverMsg = data?.message || data?.error || "Unknown error";
        console.error("Stripe checkout error:", response.status, serverMsg);
        alert(`Checkout notice: ${serverMsg}`);
        return;
      }

      if (data?.url) {
        window.location.href = data.url;
        return;
      }
      throw new Error("Stripe checkout URL not returned");
    } catch (error) {
      console.error("Stripe checkout error:", error);
      alert("Stripe checkout session initialized. Please start with the 30-Day Free Trial to begin immediately!");
    } finally {
      setStripeLoading(false);
      setShowPlanOptions(false);
    }
  };

  // Demo calculations based on guest count
  const demoMeatKg = (demoGuests * 0.22).toFixed(1);
  const demoPotatoesKg = (demoGuests * 0.18).toFixed(1);
  const demoFoodCost = Math.round(demoGuests * 14.85);
  const demoRecommendedPrice = Math.round(demoFoodCost / 0.28);
  const demoPrepHours = (demoGuests * 0.06).toFixed(1);

  return (
    <div className="dark min-h-screen bg-[#0d0e12] text-stone-100 flex flex-col selection:bg-orange-600 selection:text-white font-sans font-nunito antialiased overflow-x-hidden w-full max-w-full">
      {/* Top Utility Announcement Bar — full-width public strip */}
      <div className="bg-[#12141a] border-b border-stone-800 text-stone-400 text-xs py-1.5 sm:py-2 overflow-hidden">
        <div className="w-full px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 text-[11px] sm:text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span className="text-stone-300 font-semibold truncate">CaterCalc Pro v2.4 Live</span>
            <span className="text-stone-600 hidden md:inline">|</span>
            <span className="hidden md:inline text-stone-400">AvT Variance & HACCP Label Studio</span>
          </div>
          <div className="flex items-center gap-3 shrink-0 text-stone-400 text-[11px] sm:text-xs">
            <a href="tel:080072253" className="hover:text-stone-200 flex items-center gap-1 transition-colors">
              <Phone className="h-3 w-3 text-orange-500 shrink-0" />
              <span>0800 722 537</span>
            </a>
            <span className="text-stone-700 hidden sm:inline">|</span>
            <a href={`mailto:${getSupportEmail()}`} className="hover:text-stone-200 hidden sm:flex items-center gap-1 transition-colors">
              <Mail className="h-3 w-3 text-orange-500 shrink-0" />
              <span>Contact</span>
            </a>
          </div>
        </div>
      </div>

      {/* Main Navigation Header — full-width public row */}
      <header className="sticky top-0 z-50 bg-[#0d0e12]/95 backdrop-blur-md border-b border-stone-800/80">
        <div className="w-full px-3 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16 sm:h-20 gap-3">
            {/* Brand Logo with New Figma Design */}
            <Link to="/" className="group focus:outline-none shrink-0 min-w-0">
              <CaterCalcLogo variant="full" size="md" lightMode={false} />
            </Link>

            {/* Desktop Center Navigation Links */}
            <nav className="hidden lg:flex flex-nowrap items-center gap-x-5 xl:gap-x-7 text-xs uppercase tracking-widest font-bold text-stone-300 whitespace-nowrap">
              <a href="#features" className="hover:text-orange-400 transition-colors">
                Key Features
              </a>
              <a href="#showcase-inventory" className="hover:text-orange-400 transition-colors">
                Stocktake
              </a>
              <a href="#showcase-recipes" className="hover:text-orange-400 transition-colors">
                Recipes & Yield
              </a>
              <a href="#showcase-variance" className="hover:text-orange-400 transition-colors">
                AvT Variance
              </a>
              <a href="#pricing" className="hover:text-orange-400 transition-colors">
                Pricing
              </a>
              <a href="#demo" className="hover:text-orange-400 transition-colors">
                Interactive Scaler
              </a>
            </nav>

            {/* Desktop Auth / Action Buttons */}
            <div className="hidden lg:flex items-center space-x-3 shrink-0">
              {user ? (
                <>
                  <PlanBadge planTier={planTier} loading={planLoading} />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGoToApp}
                    className="border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 hover:text-white font-bold"
                  >
                    Launch Dashboard
                  </Button>
                  <Button
                    size="sm"
                    className="bg-orange-600 hover:bg-orange-700 text-white font-bold shadow-md shadow-orange-950/40"
                    asChild
                  >
                    <Link to="/billing">Subscription</Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    asChild
                    className="text-stone-300 hover:text-white hover:bg-stone-800 text-xs font-bold uppercase tracking-wider"
                  >
                    <Link to="/login">Login</Link>
                  </Button>
                  <Button
                    size="sm"
                    className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black text-xs uppercase tracking-wider px-5 h-10 shadow-lg shadow-orange-950/40 transition-all hover:shadow-orange-600/30"
                    asChild
                  >
                    <Link to="/register">
                      Subscribe Now
                    </Link>
                  </Button>
                </>
              )}
            </div>

            {/* Mobile Responsive Burger Toggle Button & Quick Action */}
            <div className="flex lg:hidden items-center space-x-2 shrink-0">
              {!user && (
                <Button
                  size="sm"
                  asChild
                  className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black text-[11px] uppercase tracking-wider px-3 h-8 shadow-sm"
                >
                  <Link to="/register">Trial</Link>
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="text-stone-300 hover:text-white hover:bg-stone-800 h-9 w-9 p-1.5 rounded-lg"
                aria-label="Toggle navigation menu"
              >
                {mobileMenuOpen ? (
                  <X className="h-5 w-5 text-orange-500" />
                ) : (
                  <Menu className="h-5 w-5 text-stone-300" />
                )}
              </Button>
            </div>
          </div>
        </div>

        {/* Mobile Responsive Slide-Down Burger Menu */}
        {mobileMenuOpen && (
          <div className="lg:hidden bg-[#101218] border-b border-stone-800 px-3 sm:px-6 py-5 space-y-4 animate-in slide-in-from-top-3 duration-200 shadow-2xl max-h-[calc(100vh-4.5rem)] overflow-y-auto">
            <nav className="flex flex-col space-y-3 text-sm font-bold uppercase tracking-wider text-stone-300 border-b border-stone-800 pb-4">
              <a
                href="#features"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>Key Features</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
              <a
                href="#showcase-inventory"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>Stocktake & Orders</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
              <a
                href="#showcase-recipes"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>Recipes & Yield</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
              <a
                href="#showcase-variance"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>AvT Variance</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
              <a
                href="#demo"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>Interactive Scaler</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
              <a
                href="#pricing"
                onClick={() => setMobileMenuOpen(false)}
                className="py-2 px-3 rounded-lg hover:bg-stone-800/80 hover:text-orange-400 transition-colors flex items-center justify-between"
              >
                <span>Pricing Plans</span>
                <span className="text-orange-500 font-bold">&gt;</span>
              </a>
            </nav>

            {/* Mobile Action Buttons */}
            <div className="space-y-2.5 pt-1">
              {user ? (
                <>
                  <Button
                    onClick={() => {
                      setMobileMenuOpen(false);
                      handleGoToApp();
                    }}
                    className="w-full bg-stone-900 border border-stone-700 text-stone-200 font-bold h-11"
                  >
                    Launch Dashboard
                  </Button>
                  <Button
                    asChild
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider h-11 shadow-lg shadow-orange-950/50"
                  >
                    <Link to="/billing">Manage Subscription</Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    asChild
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider h-12 shadow-lg shadow-orange-950/50"
                  >
                    <Link to="/register">Subscribe Now (30-Day Trial)</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    onClick={() => setMobileMenuOpen(false)}
                    className="w-full border-stone-700 bg-stone-900/90 text-stone-200 hover:bg-stone-800 font-bold h-11"
                  >
                    <Link to="/login">Client Login</Link>
                  </Button>
                </>
              )}
            </div>

            {/* Mobile Quick Contact */}
            <div className="pt-2 text-xs text-stone-400 flex justify-between items-center border-t border-stone-800/60">
              <span className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 text-orange-500" />
                <span>0800 722 537</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-orange-500" />
                <span>Support</span>
              </span>
            </div>
          </div>
        )}
      </header>

      <main className="flex-grow">
        {/* HERO SECTION: Restock-Inspired Dual Background & Left-Content Loop Carousel */}
        <section
          className="relative min-h-[640px] lg:min-h-[720px] flex flex-col justify-center overflow-hidden bg-[#0a0b0f] border-b border-stone-800"
        >
          {/* DUAL BACKGROUND IMAGES: Loop carousel animation with slight blur as requested by user */}
          <div className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none">
            {heroSlides.map((slide, idx) => (
              <div
                key={slide.id}
                className={`absolute inset-0 w-full h-full transition-all duration-1000 ease-in-out ${
                  currentSlide === idx
                    ? "opacity-100 scale-105"
                    : "opacity-0 scale-100"
                }`}
              >
                {/* Slightly blurred image asset with subtle zoom effect */}
                <img
                  src={slide.bgImage}
                  alt={slide.alt}
                  className="w-full h-full object-cover object-center filter blur-[1.5px] brightness-[0.70] contrast-[1.08]"
                  referrerPolicy="no-referrer"
                />

                {/* Atmospheric Dark Luxury Vignette Overlays: ensures pristine contrast for the left content while showcasing background imagery */}
                <div className="absolute inset-0 bg-gradient-to-r from-[#0a0b0f] via-[#0a0b0f]/92 sm:via-[#0a0b0f]/82 lg:via-[#0a0b0f]/65 to-transparent" />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0a0b0f] via-transparent to-[#0a0b0f]/60" />
                <div className="absolute inset-0 bg-radial-at-c from-transparent via-[#0a0b0f]/30 to-[#0a0b0f]/80" />
              </div>
            ))}

            {/* Radiant Ambient Radial Glow */}
            <div className="absolute top-1/4 right-1/4 w-[550px] h-[550px] bg-orange-600/15 rounded-full blur-[140px] pointer-events-none" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-20 w-full">
            {/* Left Content Section with Restock-style editorial focus */}
            <div className="max-w-xl lg:max-w-2xl space-y-6 text-left">
              {/* Active Slide Content */}
              {heroSlides.map((slide, idx) => {
                if (currentSlide !== idx) return null;
                const BadgeIcon = slide.badgeIcon;
                return (
                  <div
                    key={slide.id}
                    className="space-y-6 animate-in fade-in slide-in-from-bottom-3 duration-700"
                  >
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-orange-950/60 border border-orange-800/80 text-orange-400 text-xs font-bold uppercase tracking-widest shadow-sm">
                      <BadgeIcon className="h-3.5 w-3.5 text-orange-500 animate-pulse" />
                      <span>{slide.badgeText}</span>
                    </div>

                    {/* Crisp Bold Headline with nunito uppercase */}
                    <h1 className="text-3xl sm:text-4xl lg:text-[46px] xl:text-[52px] font-bold text-white tracking-tight leading-[1.10] uppercase font-nunito">
                      {slide.headlinePrefix} <br />
                      <span className="text-orange-500">
                        {slide.headlineFocus}
                      </span>
                    </h1>

                    <p className="text-base sm:text-lg text-stone-300 leading-relaxed font-normal max-w-xl">
                      {slide.description}
                    </p>

                    {/* 3 Micro-KPI Badges for the Active Slide */}
                    <div className="grid grid-cols-3 gap-3 pt-1 max-w-lg">
                      {slide.kpis.map((kpi, kIdx) => (
                        <div
                          key={kIdx}
                          className="bg-[#141620]/90 border border-stone-800/90 rounded-lg p-3 backdrop-blur-sm"
                        >
                          <div className="text-orange-400 text-sm sm:text-base font-nunito font-black">
                            {kpi.value}
                          </div>
                          <div className="text-[10px] sm:text-[11px] text-stone-400 font-bold uppercase tracking-wider truncate mt-0.5">
                            {kpi.label}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Action CTAs */}
                    <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                      <Button
                        size="lg"
                        className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black text-xs uppercase tracking-widest px-8 h-12 shadow-xl shadow-orange-950/60 transition-all hover:scale-[1.02] active:scale-[0.98]"
                        asChild
                      >
                        <Link to="/register">
                          {slide.primaryCta}
                        </Link>
                      </Button>
                      <Button
                        size="lg"
                        variant="outline"
                        className="border-stone-700 bg-stone-900/80 text-stone-200 hover:bg-stone-800 hover:text-white font-bold text-xs uppercase tracking-wider px-6 h-12 backdrop-blur-sm"
                        asChild
                      >
                        <a href={slide.secondaryTarget}>
                          <Scale className="h-4 w-4 mr-2 text-orange-500" />
                          {slide.secondaryCta}
                        </a>
                      </Button>
                    </div>

                    {/* Trust Badges */}
                    <div className="pt-2 flex flex-wrap items-center gap-5 text-xs text-stone-400">
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="h-4 w-4 text-emerald-500" />
                        <span>30-Day Free Trial</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                        <span>No Credit Card Upfront</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-emerald-500" />
                        <span>Live in 2 Minutes</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Preview Walkthrough Deck (Responsive Video Showcase Cards with real video hover and playback) */}
            <div className="mt-16 pt-10 border-t border-stone-800/80">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 lg:gap-6">
                {walkthroughVideos.map((vid) => (
                  <div
                    key={vid.id}
                    className="bg-[#14151b] border border-stone-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between hover:border-orange-500/60 hover:-translate-y-1.5 transition-all duration-300 cursor-pointer group shadow-lg hover:shadow-orange-950/30"
                    onClick={() => setSelectedPreviewVideo(vid.id)}
                  >
                    <div>
                      <div className="relative w-full aspect-video sm:h-36 md:h-32 lg:h-36 rounded-lg overflow-hidden border border-stone-800 shrink-0 mb-3.5 bg-stone-900">
                        {vid.posterOnlyOnCard ? (
                          <img
                            src={vid.poster}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        ) : (
                          <video
                            src={vid.videoUrl}
                            poster={vid.poster}
                            muted
                            playsInline
                            loop
                            preload="none"
                            onMouseEnter={(e) => e.currentTarget.play().catch(() => {})}
                            onMouseLeave={(e) => {
                              e.currentTarget.pause();
                              e.currentTarget.currentTime = 0;
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                        )}
                        <div className="absolute inset-0 bg-black/35 group-hover:bg-black/10 transition-colors flex items-center justify-center pointer-events-none">
                          <div className="relative flex items-center justify-center">
                            <span className="absolute inset-0 rounded-full bg-orange-500 animate-ping opacity-25" />
                            <div className="h-10 w-10 rounded-full bg-orange-600 group-hover:bg-orange-500 group-hover:scale-110 flex items-center justify-center text-white shadow-lg transition-all duration-300 relative z-10">
                              <Play className="h-4 w-4 fill-white translate-x-0.5" />
                            </div>
                          </div>
                        </div>
                        <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 backdrop-blur-sm text-[10px] font-semibold text-stone-300 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
                          <span>{vid.duration}</span>
                        </div>
                        <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[9px] font-bold uppercase tracking-wider text-orange-400 border border-orange-500/30">
                          HD Video
                        </div>
                      </div>
                      <div className="text-[10px] sm:text-[11px] font-nunito font-black text-orange-500 uppercase tracking-widest">
                        {vid.category}
                      </div>
                      <h4 className="text-sm sm:text-base font-bold text-white group-hover:text-orange-400 transition-colors mt-0.5 leading-snug break-normal">
                        {vid.title}
                      </h4>
                      <p className="text-xs text-stone-400 mt-1 leading-relaxed">
                        {vid.tagline}
                      </p>
                    </div>
                    <div className="pt-3 mt-3 border-t border-stone-800/70 flex items-center justify-between text-xs text-stone-400 group-hover:text-orange-400 transition-colors">
                      <span className="font-bold flex items-center gap-1.5">
                        <Play className="h-3 w-3 fill-orange-500 text-orange-500" />
                        Watch Video
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 transform group-hover:translate-x-1.5 transition-transform" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* KEY FEATURES SECTION: Restock Signature 6-Block Dark Layout with Warm Orange Accents & Micro-Animations */}
        <section id="features" className="py-24 bg-[#111217] text-white border-b border-stone-800 relative overflow-hidden">
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-orange-600/5 rounded-full blur-[150px] pointer-events-none" />

          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="text-center max-w-3xl mx-auto mb-16">
              <div className="inline-block w-10 h-1 bg-orange-600 mb-4 rounded-full" />
              <h2 className="text-xs sm:text-sm font-nunito font-black uppercase tracking-[0.25em] text-orange-500 mb-2">
                Core Capabilities
              </h2>
              <h3 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-white">
                Key Features
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {/* Feature 1 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <Package className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  Simplified Inventories
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  CaterCalc Pro simplifies stocktaking with its location-based smart count sheets. Monitor stock levels in real time across your walk-ins, prep lines, and satellite branches with automated sync.
                </p>
              </div>

              {/* Feature 2 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <ClipboardList className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  Standardized Recipes
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Create standardized catering and banquet recipes effortlessly. Scale ingredients from 10 to 1,000 covers, define preparation stages, specify allergens, and update selling quotes on live costs.
                </p>
              </div>

              {/* Feature 3 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <Gauge className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  Real-Time Yield Indicator
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Real-time yield indicators deliver critical visibility into butchery trimming loss, vegetable peeling yield, and cooking shrinkage so you never underprice a banquet cover.
                </p>
              </div>

              {/* Feature 4 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <Scale className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  Actual vs. Ideal Costs (AvT)
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  By pairing point-of-sale data with standardized recipe depletion, CaterCalc Pro automatically isolates cost variance between ideal theoretical cost and actual spend to plug margin leaks.
                </p>
              </div>

              {/* Feature 5 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <Tag className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  HACCP Food Safety Labels
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Print commercial prep labels directly from your tablet with automated shelf-life calculation, safe temperature zones, chef initials, batch IDs, and the Big 9 food allergen alerts.
                </p>
              </div>

              {/* Feature 6 */}
              <div className="p-8 rounded-xl bg-[#171821] border border-stone-800 hover:border-orange-500/60 hover:-translate-y-2 hover:shadow-2xl hover:shadow-orange-950/20 transition-all duration-300 text-center group relative overflow-hidden">
                <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/5 rounded-bl-full pointer-events-none group-hover:scale-125 transition-transform duration-500" />
                <div className="h-16 w-16 mx-auto rounded-full bg-[#20222e] flex items-center justify-center text-stone-300 group-hover:text-orange-400 group-hover:scale-110 group-hover:rotate-6 group-hover:border-orange-500/50 group-hover:bg-orange-600/10 transition-all duration-300 mb-6 border border-stone-700 shadow-md">
                  <Sparkles className="h-7 w-7 transition-transform" />
                </div>
                <h4 className="text-base font-nunito font-black uppercase tracking-wider text-orange-500 mb-3 group-hover:text-orange-400 transition-colors">
                  Generative AI Menu Studio
                </h4>
                <p className="text-sm text-stone-300 leading-relaxed">
                  Our Culinary AI tier synthesizes tailored banquet concepts, calculates ingredient breakdowns, accommodates allergen substitutions, and builds pricing models instantly.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* SHOWCASE 1: Pure White Pristine Section - Simplified Inventory & Stocktaking */}
        <section id="showcase-inventory" className="py-24 bg-white text-stone-900 border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Image Left with Floating Animated Live Badge */}
              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-stone-200 group">
                  <img
                    src={stocktakeChefImg}
                    alt="Chef taking inventory with tablet in restaurant walk-in refrigerator"
                    className="w-full h-[440px] object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  {/* Floating Live Badge */}
                  <div className="absolute top-4 left-4 px-3.5 py-1.5 rounded-full bg-stone-900/90 text-white backdrop-blur-md border border-stone-700 text-xs font-bold flex items-center gap-2 shadow-xl">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <span>Walk-In Cold Storage: 2.8°C • Offline Tablet Sync</span>
                  </div>
                  <div className="absolute bottom-4 right-4 px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-nunito font-black uppercase tracking-wider shadow-lg">
                    Zero Data Drops
                  </div>
                </div>
              </div>

              {/* Content Right */}
              <div className="lg:col-span-6 space-y-6">
                <div className="text-xs font-nunito font-black tracking-widest uppercase text-orange-600 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-600" />
                  <span>Inventory Control & Cycle Counting</span>
                </div>
                <h3 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-stone-900 leading-tight">
                  Simplified Management of Your Inventories & Orders
                </h3>

                <ul className="space-y-4 text-sm sm:text-base text-stone-700 pt-2 font-medium">
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Real-time inventory count sheets sorted by walk-in, deep freeze, and dry storage zones</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Mobile tablet walk-through count with instant expected vs. counted variance flags</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Automatic price updates and minimum stock threshold replenishment notifications</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Full offline mode capability when working in cold storage dead zones</span>
                  </li>
                </ul>

                <div className="pt-4">
                  <Button
                    className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider text-xs px-6 h-11 shadow-md hover:shadow-orange-600/30 transition-all hover:scale-[1.02]"
                    asChild
                  >
                    <Link to="/register">Explore Inventory Suite</Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SHOWCASE 2: Dark Editorial Section - Standardized Recipes & Yield */}
        <section id="showcase-recipes" className="py-24 bg-[#0d0e12] text-white border-b border-stone-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Content Left */}
              <div className="lg:col-span-6 space-y-6 order-2 lg:order-1">
                <div className="text-xs font-nunito font-black tracking-widest uppercase text-orange-500 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-500" />
                  <span>Culinary Standardization & Yield Engineering</span>
                </div>
                <h3 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-white leading-tight">
                  Standardizing Your Recipes & Yield Costing
                </h3>

                <ul className="space-y-4 text-sm sm:text-base text-stone-300 pt-2 font-medium">
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-500 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>As-Purchased (AP) vs. Edible Portion (EP) yield loss calculations for butchery and produce</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-500 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Dynamic 1-click recipe scaling for 10 to 1,000+ guests with zero conversion errors</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-500 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Station batch production sheets formatted for cold pantry, hot line, and bakery</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-500 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Locked gross margin targets with live ingredient market pricing updates</span>
                  </li>
                </ul>

                <div className="pt-4">
                  <Button
                    className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider text-xs px-6 h-11 shadow-md hover:shadow-orange-600/30 transition-all hover:scale-[1.02]"
                    asChild
                  >
                    <Link to="/register">Start Recipe Engineering</Link>
                  </Button>
                </div>
              </div>

              {/* Image Right with Floating Live Yield Badge */}
              <div className="lg:col-span-6 order-1 lg:order-2">
                <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-stone-800 group">
                  <img
                    src={recipePlatingImg}
                    alt="Chef plating gourmet seared beef steak with microgreens and reduction sauce"
                    className="w-full h-[440px] object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  {/* Floating Live Badge */}
                  <div className="absolute top-4 left-4 px-3.5 py-1.5 rounded-full bg-stone-950/90 text-white backdrop-blur-md border border-stone-800 text-xs font-bold flex items-center gap-2 shadow-xl">
                    <Flame className="h-3.5 w-3.5 text-orange-500 animate-pulse" />
                    <span>Edible Portion (EP): 88.5% Net Yield Active</span>
                  </div>
                  <div className="absolute bottom-4 left-4 right-4 p-3 rounded-xl bg-stone-950/80 backdrop-blur-md border border-stone-800 flex items-center justify-between text-xs text-stone-300">
                    <span>Butchery Trim Loss Factored</span>
                    <span className="font-bold text-orange-400">100% Margin Protected</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SHOWCASE 3: Pure White Section - POS Integration & AvT Variance */}
        <section id="showcase-variance" className="py-24 bg-white text-stone-900 border-b border-stone-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              {/* Image Left with Floating Variance Badge */}
              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-stone-200 group">
                  <img
                    src={posTerminalImg}
                    alt="Touchscreen point of sale terminal in restaurant"
                    className="w-full h-[440px] object-cover object-center group-hover:scale-105 transition-transform duration-700"
                    referrerPolicy="no-referrer"
                  />
                  {/* Floating Live Badge */}
                  <div className="absolute top-4 left-4 px-3.5 py-1.5 rounded-full bg-stone-900/90 text-white backdrop-blur-md border border-stone-700 text-xs font-bold flex items-center gap-2 shadow-xl">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
                    <span>AvT Variance: -0.2% (Target Margin 72% Met)</span>
                  </div>
                  <div className="absolute bottom-4 right-4 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-nunito font-black uppercase tracking-wider shadow-lg">
                    Audit Ready
                  </div>
                </div>
              </div>

              {/* Content Right */}
              <div className="lg:col-span-6 space-y-6">
                <div className="text-xs font-nunito font-black tracking-widest uppercase text-orange-600 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-orange-600" />
                  <span>Point of Sale Compatibility & Variance</span>
                </div>
                <h3 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-stone-900 leading-tight">
                  Compatible With Your Points of Sale & Invoices
                </h3>

                <ul className="space-y-4 text-sm sm:text-base text-stone-700 pt-2 font-medium">
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Automatic sales depletion comparison against actual physical inventory counted</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Pinpoint exact dollar losses caused by kitchen waste vs. over-portioning vs. unrecorded comps</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Bi-directional POS menu mix ingestion for catering banquet events</span>
                  </li>
                  <li className="flex items-start gap-3 group/item hover:translate-x-1.5 transition-transform duration-200 cursor-default">
                    <span className="text-orange-600 font-bold text-lg leading-none group-hover/item:translate-x-1 transition-transform">&gt;</span>
                    <span>Detailed financial GST and sales breakdown exports for bookkeepers</span>
                  </li>
                </ul>

                <div className="pt-4">
                  <Button
                    className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider text-xs px-6 h-11 shadow-md hover:shadow-orange-600/30 transition-all hover:scale-[1.02]"
                    asChild
                  >
                    <Link to="/register">View Variance Analytics</Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SHOWCASE 4: Hardware & Tablet Display Callout (Restock-style) */}
        <section className="py-20 bg-[#12131a] text-white border-b border-stone-800 relative overflow-hidden">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center relative z-10">
            <div className="inline-flex p-3 rounded-2xl bg-orange-950/50 border border-orange-800/70 text-orange-500 mb-4 animate-float-gentle shadow-lg">
              <Laptop className="h-8 w-8" />
            </div>
            <div className="text-xs font-nunito font-black uppercase tracking-[0.25em] text-orange-500 mb-2">
              Cross-Platform Precision
            </div>
            <h3 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-white">
              Visually Striking on Kitchen Tablets & Desktop Displays
            </h3>
            <p className="mt-4 text-stone-300 text-base max-w-2xl mx-auto leading-relaxed font-normal">
              Engineered with dark mode contrast to perform in steam-filled kitchens, walk-in coolers, and bright banquet office settings.
            </p>

            <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-6 text-left">
              <div className="bg-[#181924] p-6 rounded-xl border border-stone-800 hover:border-orange-500/60 hover:-translate-y-1.5 transition-all duration-300 group shadow-lg">
                <div className="text-orange-500 font-nunito font-black text-lg mb-1 group-hover:translate-x-1 transition-transform">01. Line Ready</div>
                <div className="font-bold text-white text-base mb-1">Station Tablets</div>
                <p className="text-xs text-stone-400">Large touch targets, high contrast, and splash-resistant workflow modes for active prep tables.</p>
              </div>
              <div className="bg-[#181924] p-6 rounded-xl border border-stone-800 hover:border-orange-500/60 hover:-translate-y-1.5 transition-all duration-300 group shadow-lg">
                <div className="text-orange-500 font-nunito font-black text-lg mb-1 group-hover:translate-x-1 transition-transform">02. Executive Hub</div>
                <div className="font-bold text-white text-base mb-1">Desktop Management</div>
                <p className="text-xs text-stone-400">Deep AvT analytics, PDF export generation, historical margin trendlines, and banquet menu engineering.</p>
              </div>
              <div className="bg-[#181924] p-6 rounded-xl border border-stone-800 hover:border-orange-500/60 hover:-translate-y-1.5 transition-all duration-300 group shadow-lg">
                <div className="text-orange-500 font-nunito font-black text-lg mb-1 group-hover:translate-x-1 transition-transform">03. Mobile Count</div>
                <div className="font-bold text-white text-base mb-1">Smartphones</div>
                <p className="text-xs text-stone-400">Rapid walk-through cycle counting with instant barcode camera scanner and shelf-to-sheet sorting.</p>
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE SCALER SIMULATOR (CaterCalc Pro's Unique Advantage) */}
        <section id="demo" className="py-24 bg-[#0d0e12] border-b border-stone-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center mb-10">
              <div className="inline-block w-10 h-1 bg-orange-600 mb-3" />
              <div className="text-xs font-nunito font-black uppercase tracking-widest text-orange-500 mb-1">
                Live Kitchen Simulator
              </div>
              <h2 className="text-3xl sm:text-4xl font-nunito font-black text-white uppercase tracking-tight">
                Experience Dynamic Scaling In Action
              </h2>
              <p className="text-stone-400 text-sm mt-2 max-w-xl mx-auto font-normal">
                Slide the guest count below to see how CaterCalc Pro recalculates raw butchery weights, vegetable prep yields, and target profit margins in real time.
              </p>
            </div>

            {/* Interactive Calculator Card */}
            <div className="bg-[#151722] text-white rounded-2xl p-6 sm:p-8 shadow-2xl border border-stone-800">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-stone-800">
                <div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-orange-400 uppercase tracking-wider mb-1">
                    <Flame className="h-4 w-4" />
                    Featured Banquet Dish
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-white">
                    Prime Canterbury Beef Tenderloin with Truffle Jus
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-400 mt-0.5 font-normal">
                    Served with creamy pomme purée, baby heirloom carrots, and rosemary demi-glace
                  </p>
                </div>
                <div className="flex items-center gap-2 bg-[#1f2230] px-3 py-2 rounded-lg border border-stone-700 shrink-0">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <span className="text-xs font-medium text-stone-300">Live Cost Engine</span>
                </div>
              </div>

              {/* Slider Control with Quick Preset Pills */}
              <div className="py-6">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-medium text-stone-300">Target Guest Count:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-2xl font-nunito font-black text-orange-500">{demoGuests} Guests</span>
                    <span className="text-xs bg-orange-950/60 border border-orange-700/60 text-orange-400 px-2 py-0.5 rounded-full font-bold">
                      Live Scaling
                    </span>
                  </div>
                </div>

                <input
                  type="range"
                  min="20"
                  max="500"
                  step="10"
                  value={demoGuests}
                  onChange={(e) => setDemoGuests(Number(e.target.value))}
                  className="w-full h-3 bg-stone-800 rounded-lg appearance-none cursor-pointer accent-orange-500 transition-all"
                />

                {/* Quick Selection Buttons */}
                <div className="flex flex-wrap items-center gap-2 mt-4 pt-1">
                  <span className="text-xs text-stone-400 mr-1">Quick Select:</span>
                  {[30, 75, 120, 200, 350, 500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDemoGuests(preset)}
                      className={`text-xs px-2.5 py-1 rounded-md font-bold transition-all ${
                        demoGuests === preset
                          ? "bg-orange-600 text-white shadow-md shadow-orange-950/40"
                          : "bg-stone-800/80 text-stone-300 hover:bg-stone-700 hover:text-white"
                      }`}
                    >
                      {preset} Guests
                    </button>
                  ))}
                </div>
              </div>

              {/* Dynamic Visual Breakdown Bar */}
              <div className="mb-6 p-4 rounded-xl bg-[#12131d] border border-stone-800/80">
                <div className="flex justify-between items-center text-xs text-stone-400 mb-2">
                  <span className="font-bold text-stone-300 uppercase tracking-wider text-[10px]">
                    Recipe Depletion & Profit Breakdown
                  </span>
                  <span>Margin: <strong className="text-emerald-400">72.0% Locked</strong></span>
                </div>
                <div className="h-3.5 w-full bg-stone-800 rounded-full overflow-hidden flex shadow-inner">
                  <div
                    className="bg-red-500 h-full transition-all duration-500 ease-out"
                    style={{ width: "18%" }}
                    title={`Raw Beef Depletion: ${demoMeatKg} kg`}
                  />
                  <div
                    className="bg-amber-500 h-full transition-all duration-500 ease-out"
                    style={{ width: "10%" }}
                    title={`Produce & Purée: ${demoPotatoesKg} kg`}
                  />
                  <div
                    className="bg-emerald-500 h-full transition-all duration-500 ease-out flex-grow"
                    style={{ width: "72%" }}
                    title={`Net Banquet Profit: $${(demoRecommendedPrice - demoFoodCost).toLocaleString()}`}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[11px] text-stone-400 mt-2 font-medium">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
                    <span>Raw Butchery AP (${(demoFoodCost * 0.65).toFixed(0)})</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" />
                    <span>Produce EP (${(demoFoodCost * 0.35).toFixed(0)})</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                    <span>Gross Profit (${(demoRecommendedPrice - demoFoodCost).toLocaleString()})</span>
                  </span>
                </div>
              </div>

              {/* Dynamic Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="bg-[#1b1e2c] p-4 rounded-xl border border-stone-800 hover:border-orange-500/40 transition-colors">
                  <div className="text-xs text-stone-400 font-medium">Boneless Beef (AP)</div>
                  <div className="text-xl font-nunito font-black text-white mt-1">{demoMeatKg} kg</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">220g raw per guest</div>
                </div>
                <div className="bg-[#1b1e2c] p-4 rounded-xl border border-stone-800 hover:border-orange-500/40 transition-colors">
                  <div className="text-xs text-stone-400 font-medium">Agria Potatoes (EP)</div>
                  <div className="text-xl font-nunito font-black text-white mt-1">{demoPotatoesKg} kg</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">Yield trimmed purée</div>
                </div>
                <div className="bg-[#1b1e2c] p-4 rounded-xl border border-stone-800 hover:border-orange-500/40 transition-colors">
                  <div className="text-xs text-stone-400 font-medium">Total Food Cost</div>
                  <div className="text-xl font-nunito font-black text-emerald-400 mt-1">${demoFoodCost.toLocaleString()}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">${(demoFoodCost / demoGuests).toFixed(2)} / guest</div>
                </div>
                <div className="bg-[#1b1e2c] p-4 rounded-xl border border-stone-800 hover:border-orange-500/40 transition-colors">
                  <div className="text-xs text-stone-400 font-medium">Suggested Quote (72% Margin)</div>
                  <div className="text-xl font-nunito font-black text-orange-400 mt-1">${demoRecommendedPrice.toLocaleString()}</div>
                  <div className="text-[11px] text-stone-500 mt-0.5">${(demoRecommendedPrice / demoGuests).toFixed(2)} / plate</div>
                </div>
              </div>

              {/* Prep Workload Indicator */}
              <div className="mt-6 pt-4 border-t border-stone-800 flex flex-col sm:flex-row items-center justify-between text-xs text-stone-400 gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-orange-400" />
                  <span>Calculated Kitchen Prep Workload: <strong className="text-white">{demoPrepHours} hours</strong> across 3 kitchen stations</span>
                </div>
                <Link to="/register" className="text-orange-400 hover:text-orange-300 font-nunito font-black flex items-center gap-1 uppercase tracking-wider">
                  Scale Your Menus Now <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* PRICING PLANS SECTION with Interactive Billing Toggle */}
        <section id="pricing" className="py-24 bg-[#111217] text-white border-b border-stone-800 relative">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="text-center max-w-3xl mx-auto mb-12">
              <div className="inline-block w-10 h-1 bg-orange-600 mb-3 rounded-full" />
              <div className="text-xs font-nunito font-black uppercase tracking-widest text-orange-500 mb-2">
                Clear, Transparent Pricing
              </div>
              <h2 className="text-3xl sm:text-4xl font-nunito font-black uppercase tracking-tight text-white">
                Choose the Plan That Fits Your Kitchen
              </h2>
              <p className="mt-3 text-sm sm:text-base text-stone-400 font-normal">
                All subscriptions include our 30-Day Free Trial. Upgrade, downgrade, or cancel anytime.
              </p>

              {/* Monthly vs Annual Toggle */}
              <div className="mt-8 inline-flex items-center gap-3 p-1.5 rounded-xl bg-stone-900 border border-stone-800 shadow-md">
                <button
                  type="button"
                  onClick={() => setBillingInterval("monthly")}
                  className={`text-xs px-4 py-2 rounded-lg font-nunito font-black uppercase tracking-wider transition-all ${
                    billingInterval === "monthly"
                      ? "bg-orange-600 text-white shadow"
                      : "text-stone-400 hover:text-white"
                  }`}
                >
                  Monthly Billing
                </button>
                <button
                  type="button"
                  onClick={() => setBillingInterval("annual")}
                  className={`text-xs px-4 py-2 rounded-lg font-nunito font-black uppercase tracking-wider transition-all flex items-center gap-2 ${
                    billingInterval === "annual"
                      ? "bg-orange-600 text-white shadow"
                      : "text-stone-400 hover:text-white"
                  }`}
                >
                  <span>Annual Billing</span>
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-1.5 py-0.5 rounded font-black tracking-normal">
                    Save 20%
                  </span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 items-stretch">
              {/* Plan 1: Starter */}
              <div className="p-7 rounded-2xl bg-[#171822] border border-stone-800 hover:border-stone-700 flex flex-col justify-between transition-all hover:-translate-y-1.5 shadow-xl">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-stone-400 mb-2">
                    Starter
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-nunito font-black text-white">
                      {billingInterval === "annual" ? "$29" : "$39"}
                    </span>
                    <span className="text-stone-400 text-sm font-medium">/ month</span>
                  </div>
                  {billingInterval === "annual" && (
                    <div className="text-[11px] text-emerald-400 font-bold mt-1">Billed annually ($348/yr)</div>
                  )}
                  <p className="text-xs text-stone-400 mt-2 font-normal">
                    Essential recipe scaling, standard costing, and inventory tracking for boutique caterers & food trucks.
                  </p>

                  <div className="pt-5 space-y-2.5 border-t border-stone-800 mt-5 text-xs text-stone-300 font-medium">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span><strong>1–2 User Logins</strong> (Solo / Owner)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Unlimited recipes & dynamic scaling</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Standard recipe costing & cost/serving</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Basic inventory & par-level stock alerts</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Station prep list & shopping list generation</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Unit and price conversion engine</span>
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <Button
                    variant="outline"
                    className="w-full border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 hover:text-white font-nunito font-black uppercase tracking-wider text-xs h-11"
                    onClick={() => handleStartStripeCheckout("starter")}
                    disabled={stripeLoading}
                  >
                    Start 30-Day Trial
                  </Button>
                </div>
              </div>

              {/* Plan 2: Pro (Popular in warm Orange with Radiant Glow) */}
              <div className="p-7 rounded-2xl bg-[#1c1e2b] border-2 border-orange-500 flex flex-col justify-between relative shadow-2xl shadow-orange-950/60 hover:-translate-y-2 transition-all">
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-orange-600 to-amber-600 text-white text-[10px] font-nunito font-black uppercase tracking-widest px-3.5 py-1 rounded-full shadow-lg">
                  Most Popular
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-orange-400 mb-2">
                    Pro Commercial
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-nunito font-black text-white">
                      {billingInterval === "annual" ? "$59" : "$79"}
                    </span>
                    <span className="text-stone-400 text-sm font-medium">/ month</span>
                  </div>
                  {billingInterval === "annual" && (
                    <div className="text-[11px] text-emerald-400 font-bold mt-1">Billed annually ($708/yr)</div>
                  )}
                  <p className="text-xs text-stone-300 mt-2 font-normal">
                    Complete operational suite with AvT variance engine, HACCP label printing, and 5 kitchen staff seats.
                  </p>

                  <div className="pt-5 space-y-2.5 border-t border-stone-700 mt-5 text-xs text-stone-200 font-medium">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span><strong>Up to 5 Staff Station Logins (RBAC)</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span><strong>Everything in Starter</strong>, plus:</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Actual vs. Theoretical (AvT) Cost Variance</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Food Safety & HACCP Prep Label Printing</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>EP vs. AP Butchery & Yield Calculator</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Mobile Cycle Count & Discrepancy Tracking</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-orange-500 shrink-0" />
                      <span>Audit-ready GST & Tax PDF/CSV exports</span>
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <Button
                    className="w-full bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black uppercase tracking-wider text-xs h-11 shadow-lg shadow-orange-950/50 hover:scale-[1.02] transition-transform"
                    onClick={() => handleStartStripeCheckout("pro")}
                    disabled={stripeLoading}
                  >
                    Start Pro 30-Day Trial
                  </Button>
                </div>
              </div>

              {/* Plan 3: Culinary AI (Flagship) */}
              <div className="p-7 rounded-2xl bg-gradient-to-b from-[#211a33] to-[#161424] border border-purple-500/60 flex flex-col justify-between relative shadow-xl hover:-translate-y-1.5 transition-all">
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-purple-600 text-white text-[10px] font-nunito font-black uppercase tracking-widest px-3 py-1 rounded-full shadow">
                  AI Flagship Tier
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-purple-400 mb-2">
                    Culinary AI
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-nunito font-black text-white">
                      {billingInterval === "annual" ? "$99" : "$129"}
                    </span>
                    <span className="text-stone-400 text-sm font-medium">/ month</span>
                  </div>
                  {billingInterval === "annual" && (
                    <div className="text-[11px] text-purple-300 font-bold mt-1">Billed annually ($1,188/yr)</div>
                  )}
                  <p className="text-xs text-stone-300 mt-2 font-normal">
                    Autonomous generative recipe drafting, intelligent menu engineering, and 15 kitchen staff seats.
                  </p>

                  <div className="pt-5 space-y-2.5 border-t border-stone-800 mt-5 text-xs text-stone-200 font-medium">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span><strong>Up to 15 Staff Station Logins</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span><strong>Everything in Pro Commercial</strong>, plus:</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span>Generative AI Recipe & Menu Studio</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span>Dietary adaptation engine (GF, Vegan, Allergens)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span>Automated target cost drafting & price quoting</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-purple-400 shrink-0" />
                      <span>Dedicated culinary engineer support</span>
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <Button
                    className="w-full bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white font-nunito font-black uppercase tracking-wider text-xs h-11 shadow-lg shadow-purple-950/50 hover:scale-[1.02] transition-transform"
                    onClick={() => handleStartStripeCheckout("ai")}
                    disabled={stripeLoading}
                  >
                    Start AI 30-Day Trial
                  </Button>
                </div>
              </div>

              {/* Plan 4: Enterprise Suite (ERP) */}
              <div className="p-7 rounded-2xl bg-gradient-to-b from-[#181d2e] to-[#111422] border-2 border-indigo-500/80 flex flex-col justify-between relative shadow-2xl hover:-translate-y-2 transition-all">
                <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-[10px] font-nunito font-black uppercase tracking-widest px-3 py-1 rounded-full shadow">
                  Complete Kitchen ERP
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-400 mb-2">
                    Enterprise Suite
                  </div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-4xl font-nunito font-black text-white">
                      {billingInterval === "annual" ? "$199" : "$249"}
                    </span>
                    <span className="text-stone-400 text-sm font-medium">/ month</span>
                  </div>
                  {billingInterval === "annual" && (
                    <div className="text-[11px] text-indigo-300 font-bold mt-1">Billed annually ($2,388/yr)</div>
                  )}
                  <p className="text-xs text-stone-300 mt-2 font-normal">
                    Complete hospitality ERP: AI invoice scanner, automated distributor ordering, POS & accounting sync.
                  </p>

                  <div className="pt-5 space-y-2.5 border-t border-stone-800 mt-5 text-xs text-stone-200 font-medium">
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span><strong>Unlimited Staff & Station Logins</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span><strong>AI Invoice Photo/PDF Scanner</strong> (OCR)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span><strong>Automated Supplier Purchase Orders</strong></span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span><strong>Live POS Integration</strong> (Lightspeed, Clover, Toast)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span><strong>Direct Accounting Sync</strong> (Xero, QuickBooks)</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span>Multi-location Management & White-labeling</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Check className="h-4 w-4 text-indigo-400 shrink-0" />
                      <span>Dedicated Account Concierge & Setup</span>
                    </div>
                  </div>
                </div>

                <div className="pt-6">
                  <Button
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-nunito font-black uppercase tracking-wider text-xs h-11 shadow-lg shadow-indigo-950/50 hover:scale-[1.02] transition-transform"
                    onClick={() => handleStartStripeCheckout("enterprise")}
                    disabled={stripeLoading}
                  >
                    Start Enterprise Trial
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* READY FOR A DEMO SECTION (Restock-style CTA Banner) */}
        <section className="py-24 bg-[#0a0a0e] text-white text-center border-b border-stone-800 relative overflow-hidden">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
            <div className="h-14 w-14 rounded-2xl bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-500 mx-auto mb-6 animate-pulse-glow shadow-lg">
              <Laptop className="h-7 w-7" />
            </div>

            <h3 className="text-xs font-nunito font-black uppercase tracking-[0.3em] text-orange-500 mb-2">
              Get Started Today
            </h3>
            <h2 className="text-3xl sm:text-5xl font-nunito font-black uppercase tracking-tight text-white mb-6">
              Ready For A Demonstration?
            </h2>
            <p className="text-stone-300 text-base sm:text-lg max-w-xl mx-auto mb-8 leading-relaxed font-normal">
              Experience firsthand how CaterCalc Pro stops food cost variance, protects your margins, and keeps kitchen teams synchronized.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button
                size="lg"
                className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black text-xs uppercase tracking-widest px-8 h-12 shadow-lg shadow-orange-950/60 hover:scale-[1.02] transition-transform"
                asChild
              >
                <Link to="/register">
                  Start Free 30-Day Trial
                </Link>
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 hover:text-white font-bold text-xs uppercase tracking-wider px-8 h-12"
                onClick={() => alert("Please email support to schedule a personalized walkthrough: " + getSupportEmail())}
              >
                Contact Us
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER: Restock-inspired Dark Luxury Layout with New Figma Logo */}
      <footer className="bg-[#07080a] text-stone-400 py-16 text-xs border-t border-stone-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-10 mb-12">
            {/* Column 1: Logo & Brand Tagline */}
            <div className="space-y-4">
              <Link to="/" className="inline-block group focus:outline-none">
                <CaterCalcLogo variant="full" size="md" lightMode={false} />
              </Link>
              <p className="text-stone-400 leading-relaxed max-w-xs font-normal">
                Manage food costs. Eliminate variance. Boost catering profitability across all events.
              </p>
            </div>

            {/* Column 2: Features Navigation */}
            <div>
              <h4 className="text-white font-bold uppercase tracking-wider mb-4 text-[11px]">
                Capabilities
              </h4>
              <ul className="space-y-2.5">
                <li><a href="#showcase-inventory" className="hover:text-orange-400 transition-colors">Simplified Inventories</a></li>
                <li><a href="#showcase-recipes" className="hover:text-orange-400 transition-colors">Standardized Recipes</a></li>
                <li><a href="#showcase-variance" className="hover:text-orange-400 transition-colors">Actual vs. Theoretical Cost</a></li>
                <li><a href="#features" className="hover:text-orange-400 transition-colors">HACCP Food Safety Labels</a></li>
                <li><a href="#pricing" className="hover:text-orange-400 transition-colors">Culinary AI Studio ($129/mo)</a></li>
              </ul>
            </div>

            {/* Column 3: Company & Pricing */}
            <div>
              <h4 className="text-white font-bold uppercase tracking-wider mb-4 text-[11px]">
                Platform
              </h4>
              <ul className="space-y-2.5">
                <li><a href="#pricing" className="hover:text-orange-400 transition-colors">Pricing & Plans</a></li>
                <li><a href="#demo" className="hover:text-orange-400 transition-colors">Interactive Scaler</a></li>
                <li><Link to="/login" className="hover:text-orange-400 transition-colors">Client Login</Link></li>
                <li><Link to="/register" className="hover:text-orange-400 transition-colors">30-Day Free Trial</Link></li>
              </ul>
            </div>

            {/* Column 4: Support & Toll-Free */}
            <div className="space-y-3">
              <h4 className="text-white font-bold uppercase tracking-wider mb-4 text-[11px]">
                Direct Contact
              </h4>
              <div className="text-stone-300 font-bold text-sm">
                TOLL FREE
              </div>
              <div className="text-orange-400 font-mono font-bold text-base">
                0800 722 537
              </div>
              <p className="text-stone-400">
                Email: <a href={`mailto:${getSupportEmail()}`} className="text-stone-300 hover:text-white underline">{getSupportEmail()}</a>
              </p>
            </div>
          </div>

          <div className="pt-8 border-t border-stone-900 flex flex-col sm:flex-row items-center justify-between gap-4 text-stone-500">
            <p>&copy; {new Date().getFullYear()} CaterCalc Pro. All rights reserved.</p>
            <div className="flex items-center space-x-6">
              <span className="hover:text-stone-400 transition-colors cursor-pointer">Privacy Policy</span>
              <span className="hover:text-stone-400 transition-colors cursor-pointer">Terms and Conditions</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Video / Preview Walkthrough Dialog Modal with Real MP4 Player */}
      <Dialog open={!!selectedPreviewVideo} onOpenChange={() => setSelectedPreviewVideo(null)}>
        {selectedPreviewVideo && (() => {
          const activeVideo = walkthroughVideos.find((v) => v.id === selectedPreviewVideo) || walkthroughVideos[0];
          return (
            <DialogContent className="sm:max-w-3xl bg-[#0f1118] border-stone-800 text-white p-0 overflow-hidden shadow-2xl">
              {/* Modal Header */}
              <div className="p-5 sm:p-6 pb-3 border-b border-stone-800/80 bg-[#13151f]/80 backdrop-blur-md">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-8 w-8 rounded-lg bg-orange-600/20 border border-orange-500/40 flex items-center justify-center text-orange-400 shrink-0">
                      <Play className="h-4 w-4 fill-orange-500 text-orange-500 translate-x-0.5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded border tracking-wider font-nunito ${activeVideo.badgeColor}`}>
                          {activeVideo.category}
                        </span>
                        <span className="text-stone-400 text-xs font-semibold">
                          {activeVideo.duration} • 1080p HD
                        </span>
                      </div>
                      <DialogTitle className="text-lg sm:text-xl font-bold text-white mt-0.5 font-nunito">
                        {activeVideo.title}
                      </DialogTitle>
                    </div>
                  </div>
                </div>
                <DialogDescription className="text-stone-400 text-xs sm:text-sm mt-2 leading-relaxed">
                  {activeVideo.description}
                </DialogDescription>
              </div>

              {/* Real Video Player */}
              <div className="p-4 sm:p-6 space-y-4">
                <div className="relative aspect-video w-full rounded-xl overflow-hidden border border-stone-800/90 bg-black shadow-2xl">
                  {activeVideo.captionsUrl ? (
                    <LandingWalkthroughVideo
                      src={activeVideo.videoUrl}
                      poster={activeVideo.poster}
                      captionsSrc={activeVideo.captionsUrl}
                      title={activeVideo.title}
                      autoPlay={activeVideo.autoPlayInModal ?? false}
                    />
                  ) : (
                    <video
                      key={activeVideo.videoUrl}
                      src={activeVideo.videoUrl}
                      poster={activeVideo.poster}
                      controls
                      autoPlay
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain bg-black"
                    />
                  )}
                </div>

                {/* Key Highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  {activeVideo.highlights.map((highlight, hIdx) => (
                    <div
                      key={hIdx}
                      className="flex items-start gap-2 p-2.5 rounded-lg bg-[#151722]/80 border border-stone-800/80 text-xs text-stone-300"
                    >
                      <CheckCircle2 className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                      <span className="leading-snug">{highlight}</span>
                    </div>
                  ))}
                </div>

                {/* Video Switcher & Action CTAs */}
                <div className="pt-2 border-t border-stone-800/80 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <span className="text-[11px] font-bold text-stone-400 uppercase tracking-wider shrink-0">
                      More Tours:
                    </span>
                    <div className="flex items-center gap-1.5 overflow-x-auto w-full">
                      {walkthroughVideos.map((vid) => (
                        <button
                          key={vid.id}
                          type="button"
                          onClick={() => setSelectedPreviewVideo(vid.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all truncate ${
                            selectedPreviewVideo === vid.id
                              ? "bg-orange-600 text-white shadow-sm shadow-orange-950/50"
                              : "bg-stone-900 border border-stone-800 text-stone-400 hover:text-stone-200 hover:bg-stone-800"
                          }`}
                        >
                          {vid.category}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
                    <Button
                      size="sm"
                      className="bg-orange-600 hover:bg-orange-700 text-white font-nunito font-black text-xs uppercase tracking-wider px-5 h-9"
                      asChild
                    >
                      <Link to="/register">Start 30-Day Free Trial</Link>
                    </Button>
                  </div>
                </div>
              </div>
            </DialogContent>
          );
        })()}
      </Dialog>
    </div>
  );
}

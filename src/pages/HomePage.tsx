import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Calculator,
  ShoppingCart,
  Users,
  ChefHat,
  Package,
  Menu as MenuIcon,
  Calendar,
  Trash2,
  Eye,
  EyeOff,
  Scale,
  Tag,
  Percent,
  ClipboardCheck,
  TrendingUp,
  ScanLine,
  Building2,
  Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { AnalyticsSnapshotNudge } from "@/components/AnalyticsSnapshotNudge";
import { useRecipes, useDeleteRecipe } from "@/hooks/useRecipes";
import { usePlanAccess } from "@/hooks/usePlanAccess";
import { useKitchenRole } from "@/hooks/useKitchenRole";
import { useQuery } from "@tanstack/react-query";
import { DEFAULT_GUEST_COUNT } from "@/lib/constants";

export default function HomePage() {
  const navigate = useNavigate();
  const { canViewCosts, activeRole, isPreviewing, roleConfig, clearPreviewRole } = useKitchenRole();
  const [guestCount, setGuestCount] = useState<number>(DEFAULT_GUEST_COUNT);
  const [hiddenRecipes, setHiddenRecipes] = useState<Set<string>>(new Set());
  const { canAccess, isLoading: planAccessLoading } = usePlanAccess();

  // Fetch recent recipes (limit to 3 most recent)
  const { data: recipesData, isLoading: recipesLoading } = useRecipes({
    limit: 3,
    page: 1,
  });

  // Calculate total cost for all recipes at current guest count
  const { data: costData, isLoading: costLoading } = useQuery({
    queryKey: ["homepage-cost", guestCount],
    queryFn: async () => {
      if (!recipesData?.recipes?.length)
        return { totalCost: 0, costPerGuest: 0 };

      // Calculate total cost for all recipes scaled to guest count
      let totalCost = 0;
      for (const recipe of recipesData.recipes) {
        const servings = Array.isArray(recipe.servings)
          ? recipe.servings[0]
          : recipe.servings;
        // Note: totalCost is not available in basic recipe list, using 0 as placeholder
        // In a real implementation, you'd need to fetch individual recipe costs
        const totalCostValue = 0; // Placeholder - would need to calculate from ingredients
        const scaleFactor = guestCount / (Number(servings) || 1);
        const recipeCost =
          typeof totalCostValue === "number" ? totalCostValue : 0;
        const scaledCost = recipeCost * scaleFactor;
        totalCost += scaledCost;
      }

      return {
        totalCost: totalCost,
        costPerGuest: guestCount > 0 ? totalCost / guestCount : 0,
      };
    },
    enabled: !!recipesData?.recipes?.length,
  });

  // Delete recipe mutation
  const deleteRecipeMutation = useDeleteRecipe();

  const handleDeleteRecipe = async (recipeId: string) => {
    if (window.confirm("Are you sure you want to delete this recipe?")) {
      try {
        await deleteRecipeMutation.mutateAsync(recipeId);
        // Remove from hidden recipes if it was hidden
        setHiddenRecipes((prev) => {
          const newSet = new Set(prev);
          newSet.delete(recipeId);
          return newSet;
        });
      } catch (error) {
        console.error("Failed to delete recipe:", error);
      }
    }
  };

  const handleHideRecipe = (recipeId: string) => {
    setHiddenRecipes((prev) => new Set([...Array.from(prev), recipeId]));
  };

  const handleShowRecipe = (recipeId: string) => {
    setHiddenRecipes((prev) => {
      const newSet = new Set(prev);
      newSet.delete(recipeId);
      return newSet;
    });
  };

  // Filter out hidden recipes
  const visibleRecipes =
    recipesData?.recipes?.filter((recipe) => {
      const recipeId = Array.isArray(recipe.id) ? recipe.id[0] : recipe.id;
      return !hiddenRecipes.has(recipeId as string);
    }) || [];

  // Fetch real upcoming events from API
  const { data: eventsData } = useQuery({
    queryKey: ["events", "upcoming"],
    queryFn: async () => {
      const res = await fetch("/api/events?limit=3");
      if (!res.ok) throw new Error("Failed to fetch events");
      return res.json();
    },
  });
  const upcomingEvents = (eventsData?.events || []).map((e: any) => ({
    id: e.id,
    name: e.name,
    date: e.eventDate?.split("T")[0] || "",
    guests: e.guestCount,
    status: e.status || "planning",
  }));

  return (
    <div className="bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Welcome Section */}
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight mb-1">
              Scale Your Catering Operations
            </h2>
            <p className="text-muted-foreground text-sm sm:text-base">
              Intelligent recipe scaling, station prep lists, and culinary operating tools.
            </p>
          </div>
          {isPreviewing && (
            <div className="flex items-center gap-2 p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-700 dark:text-amber-300">
              <Lock className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                Viewing as <strong>{roleConfig.label}</strong>
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearPreviewRole}
                className="h-6 text-[10px] font-bold text-amber-700 hover:bg-amber-500/20"
              >
                Reset
              </Button>
            </div>
          )}
        </div>

        {canViewCosts && (
          <div className="mb-6">
            <AnalyticsSnapshotNudge />
          </div>
        )}

        {/* Operations Command Hub */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 mb-8">
          {/* 0. Enterprise Operations & Invoice Scanner */}
          <Card
            className="border-orange-200 dark:border-orange-900/60 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/enterprise")}
          >
            <div className="absolute top-0 right-0 bg-orange-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              ENTERPRISE SUITE
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <ScanLine className="h-5 w-5 text-orange-600" />
                <CardTitle className="text-lg">AI Invoice Scanner & POs</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Snap photos of Bidfood, Sysco, or Gilmours invoices to auto-update stock and unit costs. Auto-draft and dispatch supplier POs.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Gemini OCR</Badge>
                <Badge variant="secondary">Auto PO Dispatch</Badge>
                <Badge variant="secondary">POS Live Sync</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-orange-700 dark:text-orange-400 border-orange-300 dark:border-orange-800 hover:bg-orange-500/10 font-bold">
                Launch Enterprise Suite
              </Button>
            </CardContent>
          </Card>

          {/* 0.1 Kitchen Staff & Roles (RBAC) */}
          <Card
            className="border-blue-200 dark:border-blue-900/60 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/team")}
          >
            <div className="absolute top-0 right-0 bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              STAFF PORTAL
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <Users className="h-5 w-5 text-blue-600" />
                <CardTitle className="text-lg">Kitchen Staff & Roles</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Invite prep cooks, line staff, and bar team with role-based links. Station tablets with costs securely masked.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Role Invites</Badge>
                <Badge variant="secondary">Cost Masking</Badge>
                <Badge variant="secondary">Tablet Modes</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-800 hover:bg-blue-500/10 font-bold">
                Manage Staff & Station Seats
              </Button>
            </CardContent>
          </Card>
          {/* 1. Actual vs Theoretical Costing */}
          <Card
            className="border-amber-200 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/analytics")}
          >
            <div className="absolute top-0 right-0 bg-amber-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              RESTOCK COMPETITIVE ADVANTAGE
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <Scale className="h-5 w-5 text-amber-600" />
                <CardTitle className="text-lg">Actual vs. Theoretical (AvT)</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Uncover hidden food waste, unrecorded comps, and recipe adherence drift with automated variance analytics.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Waste Tracking</Badge>
                <Badge variant="secondary">Variance %</Badge>
                <Badge variant="secondary">Cost Leakage</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-amber-700 border-amber-300 hover:bg-amber-50">
                Launch AvT Variance Engine
              </Button>
            </CardContent>
          </Card>

          {/* 2. Kitchen Prep Labels */}
          <Card
            className="border-emerald-200 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/prep-list")}
          >
            <div className="absolute top-0 right-0 bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              HACCP SAFETY
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <Tag className="h-5 w-5 text-emerald-600" />
                <CardTitle className="text-lg">Food Safety & Prep Labels</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Generate Avery-compatible prep labels with safe storage temperatures, chef initials, allergens, and batch IDs.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Allergen Flags</Badge>
                <Badge variant="secondary">Expiry Calc</Badge>
                <Badge variant="secondary">Print Ready</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-emerald-700 border-emerald-300 hover:bg-emerald-50">
                Open Label Studio
              </Button>
            </CardContent>
          </Card>

          {/* 3. EP vs AP Yield Engineering */}
          <Card
            className="border-orange-200 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/unit-converter")}
          >
            <div className="absolute top-0 right-0 bg-orange-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              YIELD TEST
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <Percent className="h-5 w-5 text-orange-600" />
                <CardTitle className="text-lg">EP / AP Yield Engineering</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Factor in trim, skinning, and cooking loss. Calculate true Edible Portion cost so you never underprice a banquet.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Butchery Trims</Badge>
                <Badge variant="secondary">Cooking Shrink</Badge>
                <Badge variant="secondary">True Cost</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-orange-700 border-orange-300 hover:bg-orange-50">
                Run Yield Calculator
              </Button>
            </CardContent>
          </Card>

          {/* 4. Physical Stocktake & Cycle Count */}
          <Card
            className="border-blue-200 hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden"
            onClick={() => navigate("/inventory")}
          >
            <div className="absolute top-0 right-0 bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-bl">
              MOBILE READY
            </div>
            <CardHeader className="pb-3 pt-5">
              <div className="flex items-center space-x-2">
                <ClipboardCheck className="h-5 w-5 text-blue-600" />
                <CardTitle className="text-lg">Cycle Count & Stocktake</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Mobile-optimized walk-through stock count by storage location. Automatically highlights shrinkage and dollar variances.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Walk Sheet</Badge>
                <Badge variant="secondary">Shrinkage $</Badge>
                <Badge variant="secondary">Instant Sync</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-blue-700 border-blue-300 hover:bg-blue-50">
                Start Stock Count
              </Button>
            </CardContent>
          </Card>

          {/* 5. Smart Recipe Scaling */}
          <Card
            className="border-orange-200 hover:shadow-lg transition-shadow cursor-pointer"
            onClick={() => navigate("/guest-scaler")}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center space-x-2">
                <ChefHat className="h-5 w-5 text-orange-600" />
                <CardTitle className="text-lg">Smart Recipe Scaling</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Dynamically scale recipes for any banquet guest count with intelligent culinary unit conversions.
              </p>
              <div className="flex items-center space-x-2 mb-3">
                <Input
                  type="number"
                  value={guestCount}
                  onChange={(e) => setGuestCount(Number(e.target.value))}
                  className="w-20"
                  min="1"
                  onClick={(e) => e.stopPropagation()}
                />
                <span className="text-sm text-muted-foreground">guests target</span>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="w-full text-orange-700 border-orange-300 hover:bg-orange-50"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate("/guest-scaler");
                }}
              >
                Scale Guest Batch
              </Button>
            </CardContent>
          </Card>

          {/* 6. Event Management */}
          <Card
            className="border-purple-200 hover:shadow-lg transition-shadow cursor-pointer"
            onClick={() => navigate("/events")}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center space-x-2">
                <Users className="h-5 w-5 text-purple-600" />
                <CardTitle className="text-lg">Banquet & Event Operations</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                End-to-end catering event management with multi-tier menus, profitability tracking, and instant food cost quotes.
              </p>
              <div className="flex flex-wrap gap-1 mb-3">
                <Badge variant="secondary">Weddings</Badge>
                <Badge variant="secondary">Buffets</Badge>
                <Badge variant="secondary">Canapés</Badge>
              </div>
              <Button variant="outline" size="sm" className="w-full text-purple-700 border-purple-300 hover:bg-purple-50">
                View All Events
              </Button>
            </CardContent>
          </Card>

          {/* 7. AI Recipe Studio */}
          <Card className="border-indigo-200 hover:shadow-lg transition-shadow">
            <CardHeader className="pb-3">
              <div className="flex items-center space-x-2">
                <ChefHat className="h-5 w-5 text-indigo-600" />
                <CardTitle className="text-lg">AI Recipe Studio</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground mb-3">
                Generate AI-assisted catering recipe drafts, ingredient scaling, and intelligent menu design.
              </p>
              {planAccessLoading || canAccess("ai") ? (
                <Button
                  className="w-full mt-3 text-indigo-700 border-indigo-300 hover:bg-indigo-50"
                  variant="outline"
                  onClick={() => navigate("/ai-studio")}
                >
                  Open AI Studio
                </Button>
              ) : (
                <Button
                  className="w-full mt-3 bg-gradient-to-r from-purple-600 to-indigo-600 text-white"
                  onClick={() =>
                    navigate(
                      `/billing?from=${encodeURIComponent("/")}&requiredPlan=ai`
                    )
                  }
                >
                  Upgrade to AI Plan ($99/mo)
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
          {/* Recent Recipes */}
          <div className="lg:col-span-2">
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle>Recent Recipes</CardTitle>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("/recipes")}
                  >
                    View All
                  </Button>
                </div>
                <CardDescription>
                  Your most recently created and modified recipes
                </CardDescription>
              </CardHeader>
              <CardContent>
                {recipesLoading ? (
                  <div className="text-center py-8 text-muted-foreground">
                    Loading recipes...
                  </div>
                ) : visibleRecipes.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <ChefHat className="h-8 w-8 mx-auto mb-2 opacity-50" />
                    <p>
                      No recipes found. Create your first recipe to get started!
                    </p>
                    <Button
                      className="mt-4"
                      onClick={() => navigate("/recipes")}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Create Recipe
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {visibleRecipes.map((recipe) => {
                      const recipeId = Array.isArray(recipe.id)
                        ? recipe.id[0]
                        : recipe.id;
                      const recipeName = Array.isArray(recipe.name)
                        ? recipe.name[0]
                        : recipe.name;
                      const recipeServings = Array.isArray(recipe.servings)
                        ? recipe.servings[0]
                        : recipe.servings;
                      const recipeCategory = Array.isArray(recipe.category)
                        ? recipe.category[0]
                        : recipe.category;
                      // Note: totalCost is not available in basic recipe list
                      const recipeTotalCost = 0; // Placeholder - would need to calculate from ingredients

                      return (
                        <div
                          key={String(recipeId)}
                          className="flex items-center justify-between p-4 border rounded-lg bg-card hover:bg-muted/50 transition-colors"
                        >
                          <div className="flex-1">
                            <h4 className="font-medium text-foreground mb-1">
                              {recipeName as string}
                            </h4>
                            <div className="flex items-center gap-4">
                              <span className="text-sm text-muted-foreground">
                                {recipeServings as number} servings
                              </span>
                              <Badge variant="secondary">
                                {recipeCategory as string}
                              </Badge>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-right">
                              <div className="font-semibold text-foreground">
                                $
                                {typeof recipeTotalCost === "number"
                                  ? recipeTotalCost.toFixed(2)
                                  : parseFloat(
                                      (recipeTotalCost as string) || "0"
                                    ).toFixed(2)}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                base cost
                              </div>
                            </div>
                            <div className="flex gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleHideRecipe(recipeId as string)
                                }
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                              >
                                <EyeOff className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleDeleteRecipe(recipeId as string)
                                }
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                                disabled={deleteRecipeMutation.isPending}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* Show hidden recipes count if any */}
                    {hiddenRecipes.size > 0 && (
                      <div className="text-center py-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            // Show all hidden recipes
                            setHiddenRecipes(new Set());
                          }}
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <Eye className="h-4 w-4 mr-2" />
                          Show {hiddenRecipes.size} hidden recipe
                          {hiddenRecipes.size !== 1 ? "s" : ""}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Upcoming Events */}
          <div>
            <Card>
              <CardHeader>
                <CardTitle>Upcoming Events</CardTitle>
                <CardDescription>
                  Your scheduled catering events
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-4 mb-4">
                  {upcomingEvents.map((event) => (
                    <div
                      key={event.id}
                      className="p-4 border rounded-lg bg-card"
                    >
                      <h4 className="font-medium text-foreground mb-2">
                        {event.name}
                      </h4>
                      <div className="space-y-1 text-sm text-muted-foreground mb-2">
                        <div>Date: {event.date}</div>
                        <div>Guests: {event.guests}</div>
                      </div>
                      <Badge
                        variant={
                          event.status === "confirmed" ? "default" : "secondary"
                        }
                      >
                        {event.status}
                      </Badge>
                    </div>
                  ))}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => navigate("/events")}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  New Event
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Features Showcase */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="text-center text-2xl">
              Everything You Need to Scale
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="text-center">
                <div className="bg-orange-100 w-12 h-12 rounded-lg flex items-center justify-center mx-auto mb-4">
                  <Calculator className="h-6 w-6 text-orange-600" />
                </div>
                <h4 className="font-semibold mb-2 text-foreground">
                  Intelligent Recipe Scaling
                </h4>
                <p className="text-sm text-muted-foreground">
                  Automatically scale recipes for any guest count with smart
                  unit conversion from cups to grams and vice versa.
                </p>
              </div>

              <div className="text-center">
                <div className="bg-blue-100 w-12 h-12 rounded-lg flex items-center justify-center mx-auto mb-4">
                  <ChefHat className="h-6 w-6 text-blue-600" />
                </div>
                <h4 className="font-semibold mb-2 text-foreground">
                  Sub-Recipe Support
                </h4>
                <p className="text-sm text-muted-foreground">
                  Build complex recipes using other recipes as ingredients with
                  automatic cost and scaling calculations.
                </p>
              </div>

              <div className="text-center">
                <div className="bg-green-100 w-12 h-12 rounded-lg flex items-center justify-center mx-auto mb-4">
                  <ShoppingCart className="h-6 w-6 text-green-600" />
                </div>
                <h4 className="font-semibold mb-2 text-foreground">
                  Smart Shopping Lists
                </h4>
                <p className="text-sm text-muted-foreground">
                  Generate consolidated shopping lists that automatically
                  combine similar ingredients across multiple recipes.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

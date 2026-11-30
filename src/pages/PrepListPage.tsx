import React, { useState } from "react";
import PrepListGenerator from "@/components/PrepListGenerator";
import PrepLabelGenerator from "@/components/PrepLabelGenerator";
import { Button } from "@/components/ui/button";
import { ClipboardList, Tag } from "lucide-react";

export default function PrepListPage() {
  const [activeTab, setActiveTab] = useState<"prep" | "labels">("prep");

  return (
    <div className="bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Module Switcher Tabs */}
        <div className="flex items-center gap-2 border-b border-border pb-4 no-print">
          <Button
            variant={activeTab === "prep" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("prep")}
            className={activeTab === "prep" ? "bg-orange-600 hover:bg-orange-700 text-white" : ""}
          >
            <ClipboardList className="h-4 w-4 mr-2" />
            Station Prep Lists & Scaler
          </Button>
          <Button
            variant={activeTab === "labels" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("labels")}
            className={activeTab === "labels" ? "bg-orange-600 hover:bg-orange-700 text-white" : ""}
          >
            <Tag className="h-4 w-4 mr-2" />
            Food Safety & Prep Labels (HACCP)
          </Button>
        </div>

        {activeTab === "prep" ? (
          <PrepListGenerator />
        ) : (
          <PrepLabelGenerator />
        )}
      </div>
    </div>
  );
}


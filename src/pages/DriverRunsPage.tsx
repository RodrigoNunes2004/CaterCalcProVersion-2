import React, { useEffect, useState } from "react";
import { Truck, Clock, MapPin, User } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface DriverRunStop {
  id: string;
  eventId: string;
  stopOrder: number;
  timeWindow: string;
  deliveryAddress: string;
  contactName: string;
  contactPhone: string;
  status: string;
}

interface DriverRun {
  id: string;
  runDate: string;
  title: string;
  driverName?: string | null;
  status: string;
  stops?: DriverRunStop[];
}

export default function DriverRunsPage() {
  const [runs, setRuns] = useState<DriverRun[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/driver-runs");
        if (!res.ok) return;
        const data = await res.json();
        setRuns(data.runs || []);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Truck className="h-5 w-5 text-orange-600" />
        <h2 className="text-2xl font-bold">Driver Runs</h2>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Loading driver run sheets...</p>
      ) : runs.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-muted-foreground">
            No driver runs scheduled yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {runs.map((run) => (
            <Card key={run.id}>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">{run.title}</CardTitle>
                  <Badge variant="secondary">{run.status}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Clock className="h-4 w-4" />
                  {new Date(run.runDate).toLocaleDateString()}
                </div>
                <div className="flex items-center gap-2 text-muted-foreground">
                  <User className="h-4 w-4" />
                  {run.driverName || "Unassigned driver"}
                </div>
                <Button size="sm" variant="outline" className="mt-2" disabled>
                  <MapPin className="h-4 w-4 mr-1" />
                  Open Stops
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

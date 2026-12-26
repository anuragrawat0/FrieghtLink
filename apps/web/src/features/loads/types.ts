export type LoadInput = {
  description: string;
  pickupCity: string; pickupRegion: string; pickupLat: number; pickupLng: number;
  deliveryCity: string; deliveryRegion: string; deliveryLat: number; deliveryLng: number;
  pickupReadyAt: string; deliveryBy: string;
};

export type LoadStatus = "DRAFT" | "OPEN" | "ASSIGNED" | "COMPLETED" | "CANCELLED";

export type Load = LoadInput & {
  id: string;
  shipperId: string;
  status: LoadStatus;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
};

export type City = readonly [city: string, region: string, latitude: number, longitude: number];
export type LoadRole = "shipper" | "carrier";

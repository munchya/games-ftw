export type BuildingType =
  | 'budgetHotel' | 'familyHotel' | 'luxuryHotel' | 'chalets'
  | 'restaurant' | 'mountainRestaurant' | 'fine' | 'bar' | 'spa' | 'rental' | 'school'
  | 'patrol' | 'groomer' | 'housing' | 'power' | 'parking' | 'station';

export interface BuildingSpec {
  name: string;
  hint: string;
  cost: number;
  staff: number;
  /** Electricity it needs, in kilowatts. */
  power: number;
  /** Meters around the middle that must stay free. */
  radius: number;
  /** Village buildings stand near the village, mountain ones where lifts and slopes start, end or meet. */
  where: 'village' | 'mountain';
  /** Skiers it can serve at once: beds, seats, rental sets or pupils. */
  room?: number;
}

export const BUILDINGS: Record<BuildingType, BuildingSpec> = {
  budgetHotel: { name: 'Budget hotel', hint: 'Cheap rooms for 240 guests', cost: 650_000, staff: 14, power: 120, radius: 30, where: 'village', room: 40 },
  familyHotel: { name: 'Family hotel', hint: 'Rooms for 330 guests, needs 2.5 stars', cost: 1_300_000, staff: 28, power: 220, radius: 36, where: 'village', room: 55 },
  luxuryHotel: { name: 'Luxury hotel', hint: 'Rooms for 210 rich guests, needs 3.7 stars', cost: 2_900_000, staff: 55, power: 380, radius: 42, where: 'village', room: 35 },
  chalets: { name: 'Private chalets', hint: 'Homes for 60 famous guests, needs 3.8 stars', cost: 3_600_000, staff: 40, power: 260, radius: 40, where: 'village', room: 10 },
  restaurant: { name: 'Restaurant', hint: 'Feeds guests in the village', cost: 260_000, staff: 14, power: 80, radius: 20, where: 'village', room: 10 },
  mountainRestaurant: { name: 'Mountain hut', hint: 'Food at the end of a lift or slope', cost: 420_000, staff: 16, power: 110, radius: 20, where: 'mountain', room: 12 },
  fine: { name: 'Fine dining', hint: 'Dinner for luxury guests and celebrities', cost: 620_000, staff: 22, power: 90, radius: 20, where: 'village', room: 8 },
  bar: { name: 'Après-ski bar', hint: 'A party after skiing, but loud', cost: 240_000, staff: 9, power: 60, radius: 18, where: 'village', room: 30 },
  spa: { name: 'Spa', hint: 'Warm pools for hotel guests', cost: 1_400_000, staff: 24, power: 300, radius: 28, where: 'village', room: 25 },
  rental: { name: 'Ski rental', hint: 'Skis and snowboards for guests without their own', cost: 180_000, staff: 7, power: 30, radius: 18, where: 'village', room: 60 },
  school: { name: 'Ski school', hint: 'Lessons that beginners love', cost: 220_000, staff: 16, power: 25, radius: 18, where: 'village', room: 25 },
  patrol: { name: 'Ski patrol', hint: 'Two more pairs on patrol, who watch 5 more slopes', cost: 170_000, staff: 8, power: 20, radius: 16, where: 'mountain' },
  groomer: { name: 'Groomer garage', hint: 'Smooths 6 km more of slopes', cost: 300_000, staff: 6, power: 60, radius: 20, where: 'village' },
  housing: { name: 'Staff housing', hint: 'Homes for 90 more staff', cost: 360_000, staff: 1, power: 60, radius: 24, where: 'village' },
  power: { name: 'Power station', hint: '3000 kW more electricity', cost: 520_000, staff: 3, power: 0, radius: 24, where: 'village' },
  parking: { name: 'Car park', hint: 'Lets 300 more guests come by car', cost: 210_000, staff: 2, power: 8, radius: 26, where: 'village' },
  station: { name: 'Train station', hint: 'With a railway for 1,020 guests. Takes 3 weeks.', cost: 4_200_000, staff: 18, power: 260, radius: 32, where: 'village' },
};
export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];

export interface HotelSpec {
  /** Room price for each person and night, in euros. */
  price: number;
  /** Stars the resort needs before it fills up. */
  stars: number;
}

export const HOTELS: Partial<Record<BuildingType, HotelSpec>> = {
  budgetHotel: { price: 38, stars: 1.6 },
  familyHotel: { price: 65, stars: 2.5 },
  luxuryHotel: { price: 190, stars: 3.7 },
  chalets: { price: 380, stars: 3.8 },
};

/** What the village has before anything is built. */
export const BASICS = { staff: 60, power: 1500, slopesPatrolled: 2, metersGroomed: 1500 };
export const ADDS = { staff: 90, power: 3000, slopesPatrolled: 5, metersGroomed: 6000 };

/** Everything within this many meters of the square belongs to the village. */
export const VILLAGE_AREA = 480;
/** So do towns of at least this many `houses`, each at most `near` meters from the next, and the land `room` meters around them. */
export const SETTLED = { near: 100, houses: 25, room: 130 };
/** What the player builds inside the village pushes its border this many meters away. */
export const VILLAGE_GROWS = 200;
/** Mountain buildings stand within this many meters of where lifts and slopes start, end or meet. */
export const MOUNTAIN_REACH = 180;

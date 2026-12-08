export type SpyfallLocation = {
  id: string
  name: string
  emoji: string
  roles: string[]
}

export const SPYFALL_LOCATIONS: SpyfallLocation[] = [
  { id: 'bollywood-set', name: 'Bollywood Film Set', emoji: '🎬', roles: ['Director', 'Lead Actor', 'Choreographer', 'Stunt Double', 'Makeup Artist', 'Cameraman', 'Extra', 'Producer'] },
  { id: 'space-station', name: 'Space Station', emoji: '🚀', roles: ['Commander', 'Flight Engineer', 'Space Tourist', 'Scientist', 'Doctor', 'Pilot', 'Alien Researcher', 'Systems Tech'] },
  { id: 'submarine', name: 'Submarine', emoji: '⚓', roles: ['Captain', 'Sonar Technician', 'Cook', 'Navigator', 'Radio Operator', 'Torpedo Officer', 'Sailor', 'Engineer'] },
  { id: 'cruise-ship', name: 'Cruise Ship', emoji: '🚢', roles: ['Captain', 'Bartender', 'Musician', 'Rich Passenger', 'Lifeguard', 'Waiter', 'Tour Guide', 'Entertainer'] },
  { id: 'bank', name: 'Bank', emoji: '🏦', roles: ['Branch Manager', 'Teller', 'Security Guard', 'Robber', 'Armored Car Driver', 'Consultant', 'Customer', 'Vault Auditor'] },
  { id: 'hospital', name: 'Hospital', emoji: '🏥', roles: ['Surgeon', 'Nurse', 'Patient', 'Intern', 'Therapist', 'Paramedic', 'Anesthesiologist', 'Visitor'] },
  { id: 'pirate-ship', name: 'Pirate Ship', emoji: '🏴‍☠️', roles: ['Captain', 'Quartermaster', 'Prisoner', 'Cannoneer', 'Lookout', 'Ship Cook', 'Cabin Boy', 'Navigator'] },
  { id: 'airport', name: 'Airport', emoji: '✈️', roles: ['Pilot', 'Flight Attendant', 'TSA Officer', 'Lost Tourist', 'Baggage Handler', 'Air Traffic Controller', 'Duty-Free Cashier', 'VIP Flyer'] },
  { id: 'train-station', name: 'Train Station', emoji: '🚆', roles: ['Conductor', 'Ticket Inspector', 'Commuter', 'Chai Vendor', 'Porter', 'Station Master', 'Backpacker', 'Security Guard'] },
  { id: 'wedding', name: 'Wedding Banquet', emoji: '💍', roles: ['Bride / Groom', 'DJ', 'Photographer', 'Wedding Planner', 'Chef', 'Nosy Relative', 'Best Friend', 'Gatecrasher'] },
  { id: 'theme-park', name: 'Theme Park', emoji: '🎢', roles: ['Ride Operator', 'Mascot', 'Ticket Seller', 'Thrill Seeker', 'Cotton Candy Vendor', 'Security', 'Parent', 'Photographer'] },
  { id: 'movie-theater', name: 'Movie Theater', emoji: '🍿', roles: ['Projectionist', 'Ticket Clerk', 'Popcorn Server', 'Film Critic', 'Usher', 'Loud Talker', 'Date Night Guest', 'Manager'] },
  { id: 'beach-resort', name: 'Beach Resort', emoji: '🏖️', roles: ['Lifeguard', 'Surf Instructor', 'Beachgoer', 'Waiter', 'Photographer', 'Ice Cream Vendor', 'Dive Master', 'Hotel Manager'] },
  { id: 'circus', name: 'Circus', emoji: '🎪', roles: ['Ringmaster', 'Acrobat', 'Clown', 'Magician', 'Juggler', 'Tightrope Walker', 'Ticket Collector', 'Spectator'] },
  { id: 'university', name: 'University', emoji: '🎓', roles: ['Professor', 'Freshman', 'Dean', 'Librarian', 'Janitor', 'Grad Student', 'Teaching Assistant', 'Exchange Student'] },
  { id: 'supermarket', name: 'Supermarket', emoji: '🛒', roles: ['Cashier', 'Butcher', 'Shopper', 'Stock Clerk', 'Store Manager', 'Sample Server', 'Security Guard', 'Delivery Driver'] },
  { id: 'hotel', name: 'Luxury Hotel', emoji: '🛎️', roles: ['Doorman', 'Concierge', 'Bellhop', 'VIP Guest', 'Housekeeper', 'Bartender', 'Chef', 'Manager'] },
  { id: 'restaurant', name: 'Fine Dining Restaurant', emoji: '🍽️', roles: ['Head Chef', 'Waiter', 'Food Critic', 'Host', 'Dishwasher', 'Musician', 'Customer', 'Sommelier'] },
  { id: 'police-station', name: 'Police Station', emoji: '🚔', roles: ['Detective', 'Police Chief', 'Suspect', 'Defense Lawyer', 'Journalist', 'Forensic Analyst', 'Officer', 'Witness'] },
  { id: 'casino', name: 'Casino', emoji: '🎰', roles: ['Dealer', 'High Roller', 'Bartender', 'Security Guard', 'Pit Boss', 'Card Counter', 'Singer', 'Tourist'] },
  { id: 'ski-resort', name: 'Ski Resort', emoji: '⛷️', roles: ['Ski Instructor', 'Lift Operator', 'Medic', 'Snowboarder', 'Lodge Host', 'Beginner', 'Photographer', 'Bartender'] },
  { id: 'art-museum', name: 'Art Museum', emoji: '🖼️', roles: ['Curator', 'Art Thief', 'Security Guard', 'Tour Guide', 'Painter', 'Art Critic', 'Student', 'Photographer'] },
  { id: 'zoo', name: 'Zoo', emoji: '🦁', roles: ['Zookeeper', 'Veterinarian', 'Tour Guide', 'Photographer', 'School Teacher', 'Gift Shop Clerk', 'Visitor', 'Trainer'] },
  { id: 'cricket-stadium', name: 'Cricket Stadium', emoji: '🏏', roles: ['Captain', 'Umpire', 'Commentator', 'Coach', 'Superfan', 'Groundskeeper', 'Snack Vendor', 'Cameraman'] },
  { id: 'spa', name: 'Day Spa', emoji: '🧖', roles: ['Masseuse', 'Receptionist', 'VIP Client', 'Esthetician', 'Yoga Instructor', 'Cleaner', 'Manager', 'First-Timer'] },
  { id: 'embassy', name: 'Embassy', emoji: '🏛️', roles: ['Ambassador', 'Security Guard', 'Diplomat', 'Visa Applicant', 'Translator', 'Secretary', 'Journalist', 'Courier'] },
  { id: 'farm', name: 'Farm', emoji: '🚜', roles: ['Farmer', 'Veterinarian', 'Harvest Worker', 'Chef Visiting', 'Delivery Driver', 'City Tourist', 'Tractor Mechanic', 'Market Buyer'] },
  { id: 'theater', name: 'Broadway Theater', emoji: '🎭', roles: ['Lead Actor', 'Stagehand', 'Director', 'Costume Designer', 'Ticket Usher', 'Critic', 'Orchestra Violinist', 'Audience Member'] },
  { id: 'subway', name: 'Subway Station', emoji: '🚇', roles: ['Train Driver', 'Street Musician', 'Commuter', 'Ticket Inspector', 'Lost Tourist', 'Newsstand Clerk', 'Cleaner', 'Security'] },
  { id: 'military-base', name: 'Military Base', emoji: '🎖️', roles: ['Commander', 'Medic', 'Pilot', 'Sentry', 'Drill Sergeant', 'Recruit', 'Radio Operator', 'Mechanic'] },
]

export const SPYFALL_BY_ID = new Map<string, SpyfallLocation>(
  SPYFALL_LOCATIONS.map(loc => [loc.id, loc])
)

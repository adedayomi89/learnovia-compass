/* Learnovia platform connection. The publishable key is designed to be public: the database rules decide what each student can see. */
window.LEARNOVIA_CLOUD = {
  URL: "https://xpsncahwbszmakaqefar.supabase.co",
  KEY: "sb_publishable_RyluqQuKr2t0wwYLXspjug_bF7XNfBd",
  APP: "planner",
  PREFIX: ["planner:"],
  EXCLUDE: ["planner:timer:"],
  WIPE: ["exemplar:mine:", "planner:", "quiet:", "map:"]
};

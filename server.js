const express = require('express');
const cors = require('cors');
require('dotenv').config();
const axios = require('axios');

// Import the mock user data
const users = require('./mockDatabase');

const { ChatGroq } = require("@langchain/groq");
const { PromptTemplate } = require('@langchain/core/prompts');

const app = express();
const PORT = process.env.PORT || 8000;

// Middleware
app.use(cors());
app.use(express.json());

// --- API Key Checks at Startup (Updated for GNews) ---
if (!process.env.GROQ_API_KEY || !process.env.GNEWS_API_KEY || !process.env.WEATHER_API_KEY) {
  console.error("FATAL ERROR: Missing an API key in your .env file. Please check GROQ_API_KEY, GNEWS_API_KEY, and WEATHER_API_KEY.");
  process.exit(1);
}

// --- AI Model Initialization ---
const llm = new ChatGroq({
  apiKey: process.env.GROQ_API_KEY,
  model: "llama-3.1-8b-instant",
  temperature: 0.2,
});

const verificationTemplate = `You are a fact-verification machine. Your only function is to return a raw JSON object. Analyze the user's claim based on general knowledge and today's date: {current_date}. Simulate checking official Indian sources like NDMA and IMD. Classify the claim as "True", "False", or "Under Verification". Provide a concise summary and a confidence score. CRITICAL INSTRUCTION: Your entire response must be ONLY the raw JSON object. Do not include any comments, explanations, markdown backticks, or any character outside of the final JSON structure.

USER'S CLAIM: "{claim}"

Required JSON format:
{{
  "claim": "{claim}",
  "status": "...",
  "confidenceScore": 0.0,
  "summary": "...",
  "sources": [ {{"name": "NDMA", "trustIndex": 98}}, {{"name": "IMD", "trustIndex": 97}} ]
}}`;

const prompt = PromptTemplate.fromTemplate(verificationTemplate);
const chain = prompt.pipe(llm);


// --- API ENDPOINTS ---

// 1. Verification Endpoint
app.post('/api/verify', async (req, res) => {
  const { claim } = req.body;
  if (!claim) {
    return res.status(400).json({ error: 'Claim is required' });
  }
  console.log(`Received claim to verify: "${claim}"`);
  try {
    const currentDate = new Date().toLocaleDateString('en-IN');
    const response = await chain.invoke({ claim, current_date: currentDate });
    const jsonString = response.content.substring(response.content.indexOf('{'), response.content.lastIndexOf('}') + 1);
    const result = JSON.parse(jsonString);
    console.log('AI verification successful:', result);
    res.json(result);
  } catch (error) {
    console.error('--- SERVER ERROR (VERIFY) ---', error);
    res.status(500).json({ error: 'The AI model failed to respond.' });
  }
});

// 2. Login Endpoint
app.post('/api/login', (req, res) => {
  const { userId } = req.body;
  if (users[userId]) {
    console.log(`User logged in: ${userId}`);
    res.json({ name: users[userId].name });
  } else {
    res.status(404).json({ error: 'User not found' });
  }
});

// 3. Dashboard Data Endpoint
app.get('/api/dashboard/:userId', (req, res) => {
  const { userId } = req.params;
  if (users[userId]) {
    console.log(`Fetching dashboard data for: ${userId}`);
    res.json({ name: users[userId].name, history: users[userId].searchHistory });
  } else {
    res.status(404).json({ error: 'User data not found' });
  }
});

// 4. News Feed Endpoint (CORRECTED to use GNews)
app.get('/api/news', async (req, res) => {
  try {
    const url = `https://gnews.io/api/v4/top-headlines?category=general&lang=en&country=in&max=10&apikey=${process.env.GNEWS_API_KEY}`;
    const response = await axios.get(url);
    const articles = response.data.articles;
    console.log(`Fetched ${articles.length} news articles from GNews.`);
    res.json(articles);
  } catch (error) {
    console.error('--- SERVER ERROR (NEWS) ---', error.message);
    res.status(500).json({ error: 'Failed to fetch news.' });
  }
});

// 5. Live Map Data Endpoint
app.get('/api/map-data', async (req, res) => {
  console.log('Fetching live map data...');
  try {
    const reliefCenters = [
      { type: 'relief', name: 'AIIMS, Delhi', lat: 28.5663, lon: 77.2109 },
      { type: 'relief', name: 'KEM Hospital, Mumbai', lat: 19.0116, lon: 72.8431 },
      { type: 'relief', name: 'NRS Medical College, Kolkata', lat: 22.5645, lon: 88.3639 },
      { type: 'relief', name: 'General Hospital, Chennai', lat: 13.0827, lon: 80.2707 },
    ];
    
    const earthquakePromise = axios.get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson');
    
    const cities = [ { name: 'Delhi', q: '28.70,77.10' }, { name: 'Mumbai', q: '19.07,72.87' }, { name: 'Kolkata', q: '22.57,88.36' }, { name: 'Chennai', q: '13.08,80.27' } ];
    const weatherPromises = cities.map(city => 
      axios.get(`http://api.weatherapi.com/v1/current.json?key=${process.env.WEATHER_API_KEY}&q=${city.q}`)
    );

    const [earthquakeResponse, ...weatherResponses] = await Promise.all([earthquakePromise, ...weatherPromises]);

    const earthquakes = earthquakeResponse.data.features.map(eq => ({
      type: 'earthquake', mag: eq.properties.mag, place: eq.properties.place, lat: eq.geometry.coordinates[1], lon: eq.geometry.coordinates[0],
    }));

    const weatherAlerts = weatherResponses.map((resp) => {
        const { current, location } = resp.data;
        const conditionCode = current.condition.code;
        const isAlert = [1063, 1066, 1069, 1072, 1087, 1114, 1117, 1135, 1147].includes(conditionCode) || (conditionCode >= 1150 && conditionCode <= 1282);
        if (isAlert) {
            return { type: 'weather', city: location.name, alert: current.condition.text, lat: location.lat, lon: location.lon };
        }
        return null;
    }).filter(alert => alert !== null);

    res.json({ earthquakes, weatherAlerts, reliefCenters });

  } catch (error) {
    console.error('--- SERVER ERROR (MAP DATA) ---', error.message);
    res.status(500).json({ error: 'Failed to fetch map data.' });
  }
});

// 6. Analytics Data Endpoint
app.get('/api/analytics', (req, res) => {
  console.log('Fetching analytics data...');
  const analyticsData = {
    newsRatio: [
      { day: 'Mon', real: 80, fake: 20 }, { day: 'Tue', real: 75, fake: 25 },
      { day: 'Wed', real: 70, fake: 30 }, { day: 'Thu', real: 85, fake: 15 },
      { day: 'Fri', real: 60, fake: 40 }, { day: 'Sat', real: 50, fake: 50 },
      { day: 'Sun', real: 75, fake: 25 },
    ],
    trendingFalseClaims: [
      "Politician announces new unsupported policy.",
      "Cyclone warning issued for a city with clear skies.",
      "Celebrity involved in a fake accident rumor.",
    ],
    misinformationHotspots: [
      { region: 'Mumbai', intensity: 9, alert: 'High volume of fake financial news.' },
      { region: 'Delhi', intensity: 7, alert: 'Political misinformation trending.' },
      { region: 'Bengaluru', intensity: 5, alert: 'Moderate tech-related rumors.' },
    ]
  };
  res.json(analyticsData);
});

// 7. Help Finder Endpoint
app.get('/api/help-finder', (req, res) => {
  console.log('Fetching help & relief data...');
  const helpData = {
    helplines: [
      { name: 'National Disaster Helpline', number: '1078' },
      { name: 'Police', number: '100' },
      { name: 'Fire', number: '101' },
      { name: 'Ambulance', number: '102' },
      { name: 'Women Helpline', number: '1091' },
    ],
    reliefCenters: [
      { name: 'St. Xavier\'s College (Shelter)', location: 'Mumbai South', type: 'Shelter' },
      { name: 'Andheri Sports Complex (Relief Camp)', location: 'Mumbai West', type: 'Relief Camp' },
      { name: 'Red Cross Society Office', location: 'Mumbai Central', type: 'NGO' },
      { name: 'KEM Hospital', location: 'Parel, Mumbai', type: 'Hospital' },
    ]
  };
  res.json(helpData);
});


// --- Start the Server ---
app.listen(PORT, () => {
  console.log(`🚀 TruthScope AI server running on http://localhost:${PORT}`);
});


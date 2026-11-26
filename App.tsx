/**
 * VaiWeather - Weather Forecast App (Experiment 14 Mini Project)
 *
 * Framework  : React Native CLI (TypeScript)
 * Navigation : React Navigation (Native Stack)
 * UI library : React Native Paper
 * Backend    : Firebase Authentication + Cloud Firestore (React Native Firebase)
 * Weather API: Open-Meteo (free, no API key)
 *
 * Screens: Splash, Login, Register, Home, Forecast, Favourites
 */
import React, { useEffect, useState } from 'react';
import { View, ScrollView, FlatList, Image, Alert, StatusBar, StyleSheet } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  PaperProvider,
  MD3LightTheme,
  Text,
  TextInput,
  Button,
  Card,
  ActivityIndicator,
} from 'react-native-paper';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from '@react-native-firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from '@react-native-firebase/firestore';

// ------------------------------------------------------------------
// 1. TYPES (list of screens and the data each screen receives)
// ------------------------------------------------------------------
type Place = {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
};

type RootStackParamList = {
  Splash: undefined;
  Login: undefined;
  Register: undefined;
  Home: { city?: string } | undefined;
  Forecast: { place: Place; weather: any };
  Favourites: undefined;
};

type Props<T extends keyof RootStackParamList> = NativeStackScreenProps<RootStackParamList, T>;

const Stack = createNativeStackNavigator<RootStackParamList>();
const PRIMARY = '#1565C0';

// ------------------------------------------------------------------
// 2. OPEN-METEO API HELPERS (REST API calls using fetch)
// ------------------------------------------------------------------

// Step A: convert a city name into latitude/longitude (Geocoding API)
async function findCity(name: string): Promise<Place> {
  const res = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1`,
  );
  const json = await res.json();
  if (!json.results || json.results.length === 0) {
    throw new Error('City not found. Please check the spelling.');
  }
  const r = json.results[0];
  return {
    name: r.name,
    country: r.country ?? '',
    latitude: r.latitude,
    longitude: r.longitude,
  };
}

// Step B: get current, hourly and 7-day weather for that location (Forecast API)
async function getWeather(place: Place) {
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${place.latitude}&longitude=${place.longitude}` +
    '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code' +
    '&hourly=temperature_2m,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
    '&timezone=auto&forecast_days=7';
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error('Could not load weather data.');
  }
  return res.json();
}

// Convert Open-Meteo "weather_code" (WMO code) into an emoji + text
function describe(code: number): string {
  if (code === 0) return '☀️ Clear sky';
  if (code <= 2) return '🌤️ Partly cloudy';
  if (code === 3) return '☁️ Cloudy';
  if (code <= 48) return '🌫️ Fog';
  if (code <= 57) return '🌦️ Drizzle';
  if (code <= 67) return '🌧️ Rain';
  if (code <= 77) return '❄️ Snow';
  if (code <= 82) return '🌧️ Rain showers';
  if (code <= 86) return '🌨️ Snow showers';
  return '⛈️ Thunderstorm';
}
const emoji = (code: number) => describe(code).split(' ')[0];

// ------------------------------------------------------------------
// 3. SCREEN 1 - SPLASH (shows app icon, then opens Login or Home)
// ------------------------------------------------------------------
function SplashScreen({ navigation }: Props<'Splash'>) {
  useEffect(() => {
    const timer = setTimeout(() => {
      // If a user is already logged in, go to Home, otherwise go to Login
      navigation.replace(getAuth().currentUser ? 'Home' : 'Login');
    }, 2000);
    return () => clearTimeout(timer);
  }, [navigation]);

  return (
    <View style={styles.splash}>
      <Image source={require('./assets/icon.png')} style={styles.logo} />
      <Text variant="headlineLarge" style={styles.splashTitle}>
        VaiWeather
      </Text>
      <Text style={styles.white}>Your daily weather companion</Text>
      <ActivityIndicator color="#fff" style={styles.mt30} />
    </View>
  );
}

// ------------------------------------------------------------------
// 4. SCREEN 2 - LOGIN (Firebase Authentication)
// ------------------------------------------------------------------
function LoginScreen({ navigation }: Props<'Login'>) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const login = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please enter email and password');
      return;
    }
    setLoading(true);
    try {
      await signInWithEmailAndPassword(getAuth(), email.trim(), password);
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } catch (e: any) {
      setLoading(false);
      Alert.alert('Login failed', e.message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
      <Image source={require('./assets/icon.png')} style={styles.smallLogo} />
      <Text variant="headlineMedium" style={styles.heading}>
        Welcome back
      </Text>
      <TextInput
        label="Email"
        mode="outlined"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />
      <TextInput
        label="Password"
        mode="outlined"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.input}
      />
      <Button
        mode="contained"
        onPress={login}
        loading={loading}
        disabled={loading}
        style={styles.button}
      >
        Login
      </Button>
      <Button onPress={() => navigation.navigate('Register')}>New user? Create an account</Button>
    </ScrollView>
  );
}

// ------------------------------------------------------------------
// 5. SCREEN 3 - REGISTER (Firebase Authentication)
// ------------------------------------------------------------------
function RegisterScreen({ navigation }: Props<'Register'>) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const register = async () => {
    if (!email || !password) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }
    if (password.length < 6) {
      Alert.alert('Error', 'Password must be at least 6 characters');
      return;
    }
    if (password !== confirm) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }
    setLoading(true);
    try {
      await createUserWithEmailAndPassword(getAuth(), email.trim(), password);
      Alert.alert('Success', 'Account created successfully!');
      navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
    } catch (e: any) {
      setLoading(false);
      Alert.alert('Registration failed', e.message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
      <Text variant="headlineMedium" style={styles.heading}>
        Create Account
      </Text>
      <TextInput
        label="Email"
        mode="outlined"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        style={styles.input}
      />
      <TextInput
        label="Password (min 6 characters)"
        mode="outlined"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.input}
      />
      <TextInput
        label="Confirm Password"
        mode="outlined"
        value={confirm}
        onChangeText={setConfirm}
        secureTextEntry
        style={styles.input}
      />
      <Button
        mode="contained"
        onPress={register}
        loading={loading}
        disabled={loading}
        style={styles.button}
      >
        Register
      </Button>
      <Button onPress={() => navigation.goBack()}>Already have an account? Login</Button>
    </ScrollView>
  );
}

// ------------------------------------------------------------------
// 6. SCREEN 4 - HOME (search city + current weather)
// ------------------------------------------------------------------
function HomeScreen({ navigation, route }: Props<'Home'>) {
  const [city, setCity] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [weather, setWeather] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const search = async (name: string) => {
    if (!name.trim()) {
      Alert.alert('Error', 'Please enter a city name');
      return;
    }
    setLoading(true);
    try {
      const p = await findCity(name.trim());
      const w = await getWeather(p);
      setPlace(p);
      setWeather(w);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
    setLoading(false);
  };

  // When a city is tapped on the Favourites screen, it is sent here and searched automatically
  const favCity = route.params?.city;
  useEffect(() => {
    if (favCity) {
      setCity(favCity);
      search(favCity);
    }
  }, [favCity]);

  // Save the current city to Firestore: users/{uid}/favourites/{cityName}
  const saveFavourite = async () => {
    const user = getAuth().currentUser;
    if (!user || !place) return;
    try {
      await setDoc(doc(getFirestore(), 'users', user.uid, 'favourites', place.name), {
        name: place.name,
        country: place.country,
        addedAt: serverTimestamp(),
      });
      Alert.alert('Saved', `${place.name} added to favourites`);
    } catch (e: any) {
      Alert.alert('Error', e.message);
    }
  };

  const logout = async () => {
    await signOut(getAuth());
    navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
  };

  return (
    <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text variant="titleMedium">Hello, {getAuth().currentUser?.email}</Text>

      <TextInput
        label="Enter city name"
        mode="outlined"
        value={city}
        onChangeText={setCity}
        onSubmitEditing={() => search(city)}
        style={styles.input}
      />
      <Button mode="contained" onPress={() => search(city)} loading={loading} disabled={loading}>
        Get Weather
      </Button>

      {weather && place && (
        <Card style={styles.card}>
          <Card.Content style={styles.center}>
            <Text variant="titleLarge">
              {place.name}, {place.country}
            </Text>
            <Text style={styles.bigTemp}>{Math.round(weather.current.temperature_2m)}°C</Text>
            <Text variant="titleMedium">{describe(weather.current.weather_code)}</Text>
            <Text style={styles.mt8}>
              Feels like {Math.round(weather.current.apparent_temperature)}°C • Humidity{' '}
              {weather.current.relative_humidity_2m}% • Wind {weather.current.wind_speed_10m} km/h
            </Text>
          </Card.Content>
          <Card.Actions>
            <Button onPress={saveFavourite}>Save Favourite</Button>
            <Button
              mode="contained"
              onPress={() => navigation.navigate('Forecast', { place, weather })}
            >
              Forecast
            </Button>
          </Card.Actions>
        </Card>
      )}

      <Button
        mode="outlined"
        onPress={() => navigation.navigate('Favourites')}
        style={styles.button}
      >
        My Favourite Cities
      </Button>
      <Button textColor="#C62828" onPress={logout}>
        Logout
      </Button>
    </ScrollView>
  );
}

// ------------------------------------------------------------------
// 7. SCREEN 5 - FORECAST (next 24 hours + next 7 days)
// ------------------------------------------------------------------
function ForecastScreen({ route }: Props<'Forecast'>) {
  const { place, weather } = route.params;
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Find the current hour in the hourly list and take the next 24 hours
  const nowHour = weather.current.time.slice(0, 13); // e.g. "2026-11-26T14"
  const start = Math.max(
    0,
    weather.hourly.time.findIndex((t: string) => t >= nowHour),
  );
  const hourIndexes: number[] = [];
  for (let i = start; i < start + 24 && i < weather.hourly.time.length; i++) {
    hourIndexes.push(i);
  }

  return (
    <ScrollView contentContainerStyle={styles.page}>
      <Text variant="headlineSmall">{place.name} Forecast</Text>

      <Text variant="titleMedium" style={styles.section}>
        Next 24 Hours
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {hourIndexes.map(i => (
          <Card key={i} style={styles.hourCard}>
            <Card.Content style={styles.center}>
              <Text>{weather.hourly.time[i].slice(11, 16)}</Text>
              <Text style={styles.emoji}>{emoji(weather.hourly.weather_code[i])}</Text>
              <Text variant="titleMedium">{Math.round(weather.hourly.temperature_2m[i])}°</Text>
            </Card.Content>
          </Card>
        ))}
      </ScrollView>

      <Text variant="titleMedium" style={styles.section}>
        Next 7 Days
      </Text>
      {weather.daily.time.map((date: string, i: number) => (
        <Card key={date} style={styles.dayCard}>
          <Card.Content style={styles.row}>
            <Text style={styles.dayName}>
              {i === 0
                ? 'Today'
                : `${days[new Date(date + 'T00:00').getDay()]} ${date.slice(8, 10)}/${date.slice(
                    5,
                    7,
                  )}`}
            </Text>
            <Text style={styles.flex1}>{describe(weather.daily.weather_code[i])}</Text>
            <Text variant="titleSmall">
              {Math.round(weather.daily.temperature_2m_max[i])}° /{' '}
              {Math.round(weather.daily.temperature_2m_min[i])}°
            </Text>
          </Card.Content>
        </Card>
      ))}
    </ScrollView>
  );
}

// ------------------------------------------------------------------
// 8. SCREEN 6 - FAVOURITES (read + delete from Firestore)
// ------------------------------------------------------------------
function FavouritesScreen({ navigation }: Props<'Favourites'>) {
  const [items, setItems] = useState<any[]>([]);
  const uid = getAuth().currentUser?.uid;

  // Listen to the user's favourites collection (list updates automatically)
  useEffect(() => {
    if (!uid) return;
    const ref = collection(getFirestore(), 'users', uid, 'favourites');
    const unsubscribe = onSnapshot(
      ref,
      snapshot => setItems(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
      error => Alert.alert('Error', error.message),
    );
    return unsubscribe;
  }, [uid]);

  const remove = async (id: string) => {
    if (!uid) return;
    await deleteDoc(doc(getFirestore(), 'users', uid, 'favourites', id));
  };

  return (
    <FlatList
      data={items}
      keyExtractor={item => item.id}
      contentContainerStyle={styles.page}
      ListEmptyComponent={
        <Text style={styles.empty}>
          No favourite cities yet.{'\n'}Search a city on Home and tap "Save Favourite".
        </Text>
      }
      renderItem={({ item }) => (
        <Card style={styles.dayCard} onPress={() => navigation.popTo('Home', { city: item.name })}>
          <Card.Content style={styles.row}>
            <View style={styles.flex1}>
              <Text variant="titleMedium">{item.name}</Text>
              <Text>{item.country}</Text>
            </View>
            <Button textColor="#C62828" onPress={() => remove(item.id)}>
              Remove
            </Button>
          </Card.Content>
        </Card>
      )}
    />
  );
}

// ------------------------------------------------------------------
// 9. APP ROOT - theme (React Native Paper) + navigation (React Navigation)
// ------------------------------------------------------------------
const theme = {
  ...MD3LightTheme,
  colors: { ...MD3LightTheme.colors, primary: PRIMARY },
};

export default function App() {
  return (
    <PaperProvider theme={theme}>
      <StatusBar barStyle="light-content" />
      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="Splash"
          screenOptions={{
            headerStyle: { backgroundColor: PRIMARY },
            headerTintColor: '#fff',
            contentStyle: { backgroundColor: '#EEF4FB' },
          }}
        >
          <Stack.Screen name="Splash" component={SplashScreen} options={{ headerShown: false }} />
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: 'Login' }} />
          <Stack.Screen
            name="Register"
            component={RegisterScreen}
            options={{ title: 'Register' }}
          />
          <Stack.Screen name="Home" component={HomeScreen} options={{ title: 'VaiWeather' }} />
          <Stack.Screen
            name="Forecast"
            component={ForecastScreen}
            options={{ title: 'Forecast' }}
          />
          <Stack.Screen
            name="Favourites"
            component={FavouritesScreen}
            options={{ title: 'Favourite Cities' }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </PaperProvider>
  );
}

// ------------------------------------------------------------------
// 10. STYLES
// ------------------------------------------------------------------
const styles = StyleSheet.create({
  splash: {
    flex: 1,
    backgroundColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 150, height: 150, borderRadius: 32 },
  splashTitle: { color: '#fff', fontWeight: 'bold', marginTop: 20 },
  white: { color: '#fff' },
  form: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  smallLogo: { width: 90, height: 90, borderRadius: 20, alignSelf: 'center' },
  heading: { textAlign: 'center', marginVertical: 16, fontWeight: 'bold' },
  page: { padding: 16, paddingBottom: 60 },
  input: { marginVertical: 8 },
  button: { marginTop: 16, marginBottom: 8 },
  card: { marginTop: 20, backgroundColor: '#fff' },
  center: { alignItems: 'center' },
  bigTemp: { fontSize: 64, fontWeight: 'bold', color: PRIMARY },
  section: { marginTop: 20, marginBottom: 8, fontWeight: 'bold' },
  hourCard: { marginRight: 8, width: 80, backgroundColor: '#fff' },
  emoji: { fontSize: 26, marginVertical: 4 },
  dayCard: { marginBottom: 8, backgroundColor: '#fff' },
  row: { flexDirection: 'row', alignItems: 'center' },
  dayName: { width: 90, fontWeight: 'bold' },
  flex1: { flex: 1 },
  empty: { textAlign: 'center', marginTop: 60, fontSize: 16 },
  mt8: { marginTop: 8, textAlign: 'center' },
  mt30: { marginTop: 30 },
});
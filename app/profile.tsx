import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { loadName, saveName } from "../lib/profileStore";

export default function Profile() {
  const [name, setName] = useState("");

  useEffect(() => {
    loadName().then((n) => n && setName(n));
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Profile</Text>

      <TextInput
        style={styles.input}
        placeholder="Your name"
        value={name}
        onChangeText={setName}
      />

      <Pressable
        style={styles.save}
        onPress={async () => {
          await saveName(name);
          router.back();
        }}
      >
        <Text style={{ color: "white" }}>Save</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  title: { fontSize: 22, marginBottom: 12 },
  input: {
    backgroundColor: "white",
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
  },
  save: {
    marginTop: 16,
    backgroundColor: "#1e90ff",
    padding: 14,
    borderRadius: 10,
    alignItems: "center",
  },
});
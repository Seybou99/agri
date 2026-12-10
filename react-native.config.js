// La bibliothèque Google native ne sert qu'à Android : iOS garde sa connexion par navigateur
module.exports = {
  dependencies: {
    '@react-native-google-signin/google-signin': { platforms: { ios: null } },
  },
};

const webpack = require('webpack');
const rules = require('./webpack.rules');
const plugins = require('./webpack.plugins');

rules.push({
  test: /\.css$/,
  use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
});

// Add webpack DefinePlugin to provide __dirname polyfill
plugins.push(
  new webpack.DefinePlugin({
    __dirname: JSON.stringify('/'),
    __filename: JSON.stringify('/index.js'),
  })
);

module.exports = {
  target: 'electron-renderer',
  module: {
    rules,
  },
  plugins: plugins,
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css'],
    fallback: {
      "path": require.resolve("path-browserify"),
      "fs": false,
      "child_process": false,
      "net": false,
      "tls": false,
    }
  },
  node: {
    __dirname: false,
    __filename: false,
    global: true,
  },
};
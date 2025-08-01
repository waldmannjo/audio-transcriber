const rules = require('./webpack.rules');

module.exports = {
  target: 'electron-preload',
  mode: 'development',
  devtool: 'eval-source-map',
  module: {
    rules: rules,
  },
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css', '.json'],
  },
  externals: {
    'electron': 'commonjs electron'
  },
  // Preserve Node.js globals for preload scripts
  node: {
    __dirname: true,
    __filename: true,
    global: true,
  },
};
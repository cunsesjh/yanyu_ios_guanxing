'use strict';

const {loadAWash} = require('./context');

function loadFixedChainContext() {
    return loadAWash();
}

module.exports = {loadFixedChainContext};

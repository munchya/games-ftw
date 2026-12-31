import * as THREE from 'three';

/**
 * With two shadows of the sun, the second one is taken from much closer: it is used around the skier, and the first
 * one everywhere else. Both together still are only one light. This changes the lighting of three.js for all materials.
 */
const ORIGINAL = '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )';
const BOTH = `#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 2 && defined( RE_Direct )

	getDirectionalLightInfo( directionalLights[ 0 ], directLight );
	if ( directLight.visible && receiveShadow ) {
		vec4 closeBy = vDirectionalShadowCoord[ 1 ];
		vec2 rim = min( closeBy.xy, 1. - closeBy.xy );
		float sharp = smoothstep( 0., .08, min( rim.x, rim.y ) ), sunny = 1.;
		if ( sharp < 1. ) sunny = getShadow( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize, 1., directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, vDirectionalShadowCoord[ 0 ] );
		if ( sharp > 0. ) sunny = mix( sunny, getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1., directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, closeBy ), sharp );
		directLight.color *= sunny;
	}
	RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );

#elif ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`;

if (!THREE.ShaderChunk.lights_fragment_begin.includes(ORIGINAL)) throw new Error('The lighting of three.js has changed');
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(ORIGINAL, BOTH);

import Clutter from 'gi://Clutter';
import Cogl from 'gi://Cogl';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Graphene from 'gi://Graphene';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {ShakeDetector} from './shake.js';

const BLEND_STRING =
    'RGB = ADD(SRC_COLOR * (1 - DST_COLOR), DST_COLOR * (1 - SRC_COLOR[A]))\n' +
    'A = ADD(SRC_COLOR, DST_COLOR * (1 - SRC_COLOR[A]))';

const ENLARGE_DURATION_MS = 140;
const SHRINK_DURATION_MS = 260;

const FRAGMENT_DECLARATIONS = `
uniform float invert_light_body;
uniform float outline_enabled;
uniform float step_u;
uniform float step_v;

float ic_ray_reaches_outside(sampler2D tex, vec2 origin, vec2 dir, vec2 step_uv, float inv_light) {
    for (int i = 1; i <= 7; i++) {
        vec2 uv = origin + dir * step_uv * float(i);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0)
            return 1.0;

        vec4 s = texture2D(tex, uv);
        if (s.a < 0.65)
            return 1.0;

        vec3 s_straight = clamp(s.rgb / s.a, 0.0, 1.0);
        float s_lum = dot(s_straight, vec3(0.299, 0.587, 0.114));
        float s_dark = 1.0 - smoothstep(0.35, 0.65, s_lum);
        float s_light = smoothstep(0.35, 0.65, s_lum);
        float s_body = mix(s_dark, s_light, inv_light);
        if (s.a >= 0.75 && s_body > 0.65)
            return 0.0;
    }
    return 0.0;
}
`;

const FRAGMENT_POST_CODE = `
{
    vec4 c = cogl_color_out;
    float a = c.a;
    if (a <= 0.001) {
        cogl_color_out = vec4(0.0);
    } else {
        vec3 straight = clamp(c.rgb / a, 0.0, 1.0);
        float lum = dot(straight, vec3(0.299, 0.587, 0.114));
        float chroma = max(straight.r, max(straight.g, straight.b))
                     - min(straight.r, min(straight.g, straight.b));
        float colorMask = smoothstep(0.18, 0.35, chroma);
        // Suppress inversion on faint translucent drop-shadow pixels.
        float solid = smoothstep(0.40, 0.70, a);
        // Dark-body themes (Yaru, Adwaita, DMZ-Black): invert dark interior (lum < 0.5).
        // Light-body themes (DMZ-White, whiteglass): invert light interior (lum > 0.5).
        float darkMask = 1.0 - smoothstep(0.35, 0.65, lum);
        float lightMask = smoothstep(0.35, 0.65, lum);
        float bodyMask = mix(darkMask, lightMask, invert_light_body);

        // Distinguish outer border pixels from interior contrasting details
        // (such as wait spinners, zoom +/-, copy +, or hand finger lines).
        // Only outer border pixels stay dark; interior details blend toward DST
        // so they contrast against the inverted (1 - DST) cursor body.
        float outerOutline = 0.0;
        if (outline_enabled > 0.5 && solid > 0.01 && bodyMask < 0.95 && colorMask < 0.95) {
            vec2 uv = cogl_tex_coord0_in.st;
            vec2 step_uv = vec2(step_u, step_v);
            float hit = 0.0;
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(1.0, 0.0), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(-1.0, 0.0), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(0.0, 1.0), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(0.0, -1.0), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(0.7071, 0.7071), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(0.7071, -0.7071), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(-0.7071, 0.7071), step_uv, invert_light_body));
            hit = max(hit, ic_ray_reaches_outside(cogl_sampler0, uv, vec2(-0.7071, -0.7071), step_uv, invert_light_body));
            outerOutline = hit;
        }

        float monoSolid = solid * (1.0 - colorMask);
        float invAlpha = bodyMask * monoSolid * a;
        float outlineAlpha = (1.0 - bodyMask) * outerOutline * outline_enabled * monoSolid * a;
        float shadowAlpha = (1.0 - solid) * a * 0.35;
        float outAlpha = clamp(invAlpha + outlineAlpha + shadowAlpha, 0.0, 1.0);
        cogl_color_out = vec4(invAlpha, invAlpha, invAlpha, outAlpha);
    }
}
`;

const COLOR_OVERLAY_POST_CODE = `
{
    vec4 c = cogl_color_out;
    float a = c.a;
    if (a <= 0.001) {
        cogl_color_out = vec4(0.0);
    } else {
        vec3 straight = clamp(c.rgb / a, 0.0, 1.0);
        float chroma = max(straight.r, max(straight.g, straight.b))
                     - min(straight.r, min(straight.g, straight.b));
        float colorMask = smoothstep(0.18, 0.35, chroma);
        float solid = smoothstep(0.40, 0.70, a);
        cogl_color_out = c * (colorMask * solid);
    }
}
`;

const InvertedCursorContent = GObject.registerClass({
    Implements: [Clutter.Content],
}, class InvertedCursorContent extends GObject.Object {
    _init() {
        super._init();
        this._texture = null;
        this._scale = 1.0;
        this._monitorScale = 1.0;
        this._invertEnabled = true;
        this._outlineEnabled = true;
        this._invertLightBody = false;
        this._pipeline = null;
        this._colorPipeline = null;
        this._invertLightBodyLoc = -1;
        this._outlineEnabledLoc = -1;
        this._stepULoc = -1;
        this._stepVLoc = -1;
    }

    _textureScale() {
        if (!this._texture)
            return 1.0;

        const avgSize = (this._texture.get_width() + this._texture.get_height()) / 2;
        return Math.max(1.0, Math.floor(avgSize / Meta.prefs_get_cursor_size() + 0.1));
    }

    _recomputeScale() {
        const scale = this._textureScale() / this._monitorScale;
        if (this._scale !== scale) {
            this._scale = scale;
            return true;
        }
        return false;
    }

    get texture() {
        return this._texture;
    }

    set texture(coglTexture) {
        if (this._texture === coglTexture)
            return;

        const oldTexture = this._texture;
        this._texture = coglTexture;
        if (this._pipeline) {
            if (coglTexture)
                this._pipeline.set_layer_texture(0, coglTexture);
            else
                this._pipeline.set_layer_null_texture(0);
        }
        if (this._colorPipeline) {
            if (coglTexture)
                this._colorPipeline.set_layer_texture(0, coglTexture);
            else
                this._colorPipeline.set_layer_null_texture(0);
        }
        this._syncTextureUniforms();
        this.invalidate();

        if (!oldTexture || !coglTexture ||
            oldTexture.get_width() !== coglTexture.get_width() ||
            oldTexture.get_height() !== coglTexture.get_height()) {
            this._recomputeScale();
            this.invalidate_size();
        }
    }

    set monitorScale(monitorScale) {
        this._monitorScale = monitorScale || 1.0;
        if (this._recomputeScale())
            this.invalidate_size();
    }

    refreshSize() {
        if (this._recomputeScale())
            this.invalidate_size();
        this.invalidate();
    }

    set invertEnabled(value) {
        const boolVal = Boolean(value);
        if (this._invertEnabled === boolVal)
            return;
        this._invertEnabled = boolVal;
        this.invalidate();
    }

    set outlineEnabled(value) {
        const boolVal = Boolean(value);
        if (this._outlineEnabled === boolVal)
            return;
        this._outlineEnabled = boolVal;
        this._syncUniforms();
        this.invalidate();
    }

    set invertLightBody(value) {
        const boolVal = Boolean(value);
        if (this._invertLightBody === boolVal)
            return;
        this._invertLightBody = boolVal;
        this._syncUniforms();
        this.invalidate();
    }

    _syncUniforms() {
        if (!this._pipeline)
            return;

        if (this._invertLightBodyLoc >= 0) {
            this._pipeline.set_uniform_1f(
                this._invertLightBodyLoc,
                this._invertLightBody ? 1.0 : 0.0
            );
        }
        if (this._outlineEnabledLoc >= 0) {
            this._pipeline.set_uniform_1f(
                this._outlineEnabledLoc,
                this._outlineEnabled ? 1.0 : 0.0
            );
        }
        this._syncTextureUniforms();
    }

    _syncTextureUniforms() {
        if (!this._pipeline || !this._texture)
            return;

        const width = Math.max(1, this._texture.get_width());
        const height = Math.max(1, this._texture.get_height());
        const stepU = Math.max(1.0 / width, 1.0 / 48.0);
        const stepV = Math.max(1.0 / height, 1.0 / 48.0);

        if (this._stepULoc >= 0)
            this._pipeline.set_uniform_1f(this._stepULoc, stepU);
        if (this._stepVLoc >= 0)
            this._pipeline.set_uniform_1f(this._stepVLoc, stepV);
    }

    _ensurePipeline(paintContext) {
        if (this._pipeline)
            return;

        const framebuffer = paintContext.get_framebuffer();
        const coglContext = framebuffer.get_context();
        const pipeline = Cogl.Pipeline.new(coglContext);

        pipeline.set_blend(BLEND_STRING);
        pipeline.set_layer_filters(
            0,
            Cogl.PipelineFilter.LINEAR,
            Cogl.PipelineFilter.LINEAR
        );
        pipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);

        const snippet = Cogl.Snippet.new(
            Cogl.SnippetHook.FRAGMENT,
            FRAGMENT_DECLARATIONS,
            FRAGMENT_POST_CODE
        );
        pipeline.add_snippet(snippet);

        this._invertLightBodyLoc = pipeline.get_uniform_location('invert_light_body');
        this._outlineEnabledLoc = pipeline.get_uniform_location('outline_enabled');
        this._stepULoc = pipeline.get_uniform_location('step_u');
        this._stepVLoc = pipeline.get_uniform_location('step_v');
        this._pipeline = pipeline;

        const colorPipeline = Cogl.Pipeline.new(coglContext);
        colorPipeline.set_layer_filters(
            0,
            Cogl.PipelineFilter.LINEAR,
            Cogl.PipelineFilter.LINEAR
        );
        colorPipeline.set_layer_wrap_mode(0, Cogl.PipelineWrapMode.CLAMP_TO_EDGE);
        const colorSnippet = Cogl.Snippet.new(
            Cogl.SnippetHook.FRAGMENT,
            '',
            COLOR_OVERLAY_POST_CODE
        );
        colorPipeline.add_snippet(colorSnippet);
        this._colorPipeline = colorPipeline;

        this._syncUniforms();

        if (this._texture) {
            pipeline.set_layer_texture(0, this._texture);
            colorPipeline.set_layer_texture(0, this._texture);
        }
    }

    vfunc_get_preferred_size() {
        if (!this._texture)
            return [false, 0, 0];

        const width = this._texture.get_width() / this._scale;
        const height = this._texture.get_height() / this._scale;
        return [true, width, height];
    }

    vfunc_paint_content(actor, node, paintContext) {
        if (!this._texture)
            return;

        if (!this._invertEnabled) {
            const [minFilter, magFilter] = actor.get_content_scaling_filters();
            const textureNode = new Clutter.TextureNode(
                this._texture,
                null,
                minFilter,
                magFilter
            );
            textureNode.set_name('InvertedCursorNormal');
            node.add_child(textureNode);
            textureNode.add_rectangle(actor.get_content_box());
            return;
        }

        this._ensurePipeline(paintContext);
        this._pipeline.set_layer_texture(0, this._texture);
        this._colorPipeline.set_layer_texture(0, this._texture);
        this._syncTextureUniforms();

        const box = actor.get_content_box();

        const pipelineNode = new Clutter.PipelineNode(this._pipeline);
        pipelineNode.set_name('InvertedCursorContent');
        node.add_child(pipelineNode);
        pipelineNode.add_texture_rectangle(box, 0, 0, 1, 1);

        const colorNode = new Clutter.PipelineNode(this._colorPipeline);
        colorNode.set_name('InvertedCursorColorOverlay');
        node.add_child(colorNode);
        colorNode.add_texture_rectangle(box, 0, 0, 1, 1);
    }

    destroy() {
        this._texture = null;
        this._pipeline = null;
        this._colorPipeline = null;
    }
});

export default class InvertedCursorExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._interfaceSettings = new Gio.Settings({
            schema_id: 'org.gnome.desktop.interface',
        });
        this._cursorTracker = global.backend.get_cursor_tracker();

        this._shakeDetector = new ShakeDetector(
            this._settings.get_int('shake-threshold')
        );
        this._isEnlarged = false;
        this._shrinkTimeoutId = 0;

        this._content = new InvertedCursorContent();
        this._cursorActor = new Clutter.Actor({
            name: 'inverted-cursor-actor',
            reactive: false,
            request_mode: Clutter.RequestMode.CONTENT_SIZE,
            content: this._content,
        });

        this._cursorRoot = new Clutter.Actor({
            name: 'inverted-cursor-root',
            reactive: false,
            pivot_point: new Graphene.Point({x: 0, y: 0}),
        });
        this._cursorRoot.add_child(this._cursorActor);

        global.stage.add_child(this._cursorRoot);

        const backend = this._cursorRoot.get_context().get_backend();
        this._seat = backend.get_default_seat();

        this._applySettings();
        this._updateThemeMode();
        this._updatePosition(false);
        this._updateSprite();

        this._settings.connectObject(
            'changed::invert-enabled', () => this._applySettings(),
            'changed::outline-enabled', () => this._applySettings(),
            'changed::shake-enabled', () => this._applySettings(),
            'changed::shake-scale', () => this._applySettings(),
            'changed::shake-threshold', () => this._applySettings(),
            this
        );

        this._interfaceSettings.connectObject(
            'changed::cursor-theme', () => this._updateThemeMode(),
            'changed::cursor-size', () => this._updateSprite(),
            this
        );

        this._cursorTracker.connectObject(
            'cursor-changed', () => this._updateSprite(),
            'position-invalidated', () => this._updatePosition(true),
            'cursor-prefs-changed', () => this._updateSprite(),
            this
        );

        global.stage.connectObject(
            'child-added', () => this._raiseCursor(),
            this
        );

        this._raiseCursor();

        global.compositor.disable_unredirect();
        this._seat.inhibit_unfocus();
        this._cursorTracker.inhibit_cursor_visibility();
    }

    disable() {
        this._clearShrinkTimeout();

        if (this._cursorRoot)
            this._cursorRoot.remove_all_transitions();

        if (this._cursorTracker) {
            this._cursorTracker.disconnectObject(this);
            this._cursorTracker.uninhibit_cursor_visibility();
            this._cursorTracker = null;
        }

        if (this._seat) {
            this._seat.uninhibit_unfocus();
            this._seat = null;
        }

        global.compositor.enable_unredirect();
        global.stage.disconnectObject(this);

        if (this._settings) {
            this._settings.disconnectObject(this);
            this._settings = null;
        }

        if (this._interfaceSettings) {
            this._interfaceSettings.disconnectObject(this);
            this._interfaceSettings = null;
        }

        if (this._shakeDetector) {
            this._shakeDetector.reset();
            this._shakeDetector = null;
        }

        if (this._content) {
            this._content.destroy();
            this._content = null;
        }

        if (this._cursorRoot) {
            this._cursorRoot.destroy();
            this._cursorRoot = null;
            this._cursorActor = null;
        }

        this._isEnlarged = false;
    }

    _applySettings() {
        this._content.invertEnabled = this._settings.get_boolean('invert-enabled');
        this._content.outlineEnabled = this._settings.get_boolean('outline-enabled');
        this._shakeEnabled = this._settings.get_boolean('shake-enabled');
        this._shakeScale = this._settings.get_double('shake-scale');
        this._shakeDetector.threshold = this._settings.get_int('shake-threshold');

        if (!this._shakeEnabled && this._isEnlarged) {
            this._clearShrinkTimeout();
            this._shrinkCursor();
        } else if (this._isEnlarged) {
            this._animateScale(this._shakeScale, ENLARGE_DURATION_MS);
        }
    }

    _raiseCursor() {
        if (this._cursorRoot && this._cursorRoot.get_parent() === global.stage)
            global.stage.set_child_above_sibling(this._cursorRoot, null);
    }

    _updateThemeMode() {
        const theme = (this._interfaceSettings.get_string('cursor-theme') || '').toLowerCase();
        const isLightBody = theme.includes('white') || theme.includes('light');
        this._content.invertLightBody = isLightBody;
    }

    _updatePosition(detectShake) {
        const [x, y] = global.get_pointer();
        this._cursorRoot.set_position(x, y);

        const monitor = Main.layoutManager.findMonitorForPoint(x, y);
        this._content.monitorScale = monitor ? monitor.geometry_scale : 1.0;

        if (detectShake && this._shakeEnabled) {
            const nowMs = GLib.get_monotonic_time() / 1000;
            if (this._shakeDetector.addSample(x, y, nowMs))
                this._enlargeCursor();
        }
    }

    _enlargeCursor() {
        this._clearShrinkTimeout();

        if (!this._isEnlarged) {
            this._isEnlarged = true;
            this._animateScale(this._shakeScale, ENLARGE_DURATION_MS);
        }

        const holdMs = this._settings.get_int('shake-duration');
        this._shrinkTimeoutId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT,
            holdMs,
            () => {
                this._shrinkTimeoutId = 0;
                this._shrinkCursor();
                return GLib.SOURCE_REMOVE;
            }
        );
    }

    _shrinkCursor() {
        this._isEnlarged = false;
        this._animateScale(1.0, SHRINK_DURATION_MS);
    }

    _animateScale(scale, duration) {
        if (!this._cursorRoot)
            return;

        this._cursorRoot.remove_all_transitions();
        this._cursorRoot.ease({
            scale_x: scale,
            scale_y: scale,
            duration,
            mode: Clutter.AnimationMode.EASE_OUT_QUAD,
        });
    }

    _clearShrinkTimeout() {
        if (this._shrinkTimeoutId) {
            GLib.Source.remove(this._shrinkTimeoutId);
            this._shrinkTimeoutId = 0;
        }
    }

    _updateSprite() {
        const sprite = this._cursorTracker.get_sprite();
        if (sprite) {
            this._content.texture = sprite;
            this._content.refreshSize();
            const [xHot, yHot] = this._cursorTracker.get_hot();
            this._cursorActor.set({
                translation_x: -xHot,
                translation_y: -yHot,
            });
            this._cursorActor.show();
        } else {
            this._content.texture = null;
            this._cursorActor.hide();
        }
    }
}

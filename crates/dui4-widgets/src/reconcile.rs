use std::collections::VecDeque;

use dui4_core::{NodeId, Style};

use crate::element::{
    button_style, image_style, input_style, overlay_style, scroll_content_style, scroll_outer_style,
    view_style, ButtonProps, Element, ElementKind, ImageProps, InputProps, NodeRef, OverlayProps,
    ScrollProps, TextProps, ViewProps,
};
use crate::input::InputState;
use crate::runtime::{OverlayMeta, Runtime};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Tag {
    View,
    Text,
    Image,
    Input,
    Button,
    Scroll,
    ScrollContent,
    Overlay,
}

pub(crate) struct MountedNode {
    pub node: NodeId,
    pub tag: Tag,
    pub key: Option<String>,
    pub node_ref: Option<NodeRef>,
    pub children: Vec<MountedNode>,
}

pub(crate) struct PendingOverlay<'a> {
    pub key: Option<String>,
    pub node_ref: Option<NodeRef>,
    pub props: &'a OverlayProps,
    pub children: &'a [Element],
    pub default_wrap: bool,
}

fn tag_of(kind: &ElementKind) -> Tag {
    match kind {
        ElementKind::View { .. } => Tag::View,
        ElementKind::Text(_) => Tag::Text,
        ElementKind::Image(_) => Tag::Image,
        ElementKind::Input(_) => Tag::Input,
        ElementKind::Button { .. } => Tag::Button,
        ElementKind::Scroll { .. } => Tag::Scroll,
        ElementKind::Overlay { .. } => Tag::Overlay,
    }
}

impl Runtime {
    /// Re-run the component tree, diff against the old mounted tree, and incrementally update the node tree. Overlay elements are extracted into a separate layer.
    pub(crate) fn rebuild_tree(&mut self) {
        let el = (self.build)();
        let mut pending: VecDeque<PendingOverlay<'_>> = VecDeque::new();
        self.window_roles.clear();

        let old_root = self.mounted.take();
        let root = self.reconcile_node(old_root, &el, &mut pending, true);
        self.root = root.as_ref().map(|m| m.node);
        self.mounted = root;

        self.overlay_meta.clear();
        let old_overlays = std::mem::take(&mut self.overlays);
        let mut old_slots: Vec<Option<MountedNode>> = old_overlays.into_iter().map(Some).collect();
        let mut new_overlays = Vec::new();
        while let Some(p) = pending.pop_front() {
            let idx = match &p.key {
                Some(k) => old_slots
                    .iter()
                    .position(|s| s.as_ref().is_some_and(|m| m.key.as_deref() == Some(k.as_str()))),
                None => old_slots
                    .iter()
                    .position(|s| s.as_ref().is_some_and(|m| m.key.is_none())),
            };
            let old = idx.and_then(|i| old_slots[i].take());
            let mounted = self.reconcile_overlay(
                old,
                p.key,
                p.node_ref,
                p.props,
                p.children,
                p.default_wrap,
                &mut pending,
            );
            new_overlays.push(mounted);
        }
        for slot in old_slots.into_iter().flatten() {
            self.unmount(slot);
        }
        self.overlays = new_overlays;
    }

    fn reconcile_node<'a>(
        &mut self,
        old: Option<MountedNode>,
        el: &'a Element,
        pending: &mut VecDeque<PendingOverlay<'a>>,
        default_wrap: bool,
    ) -> Option<MountedNode> {
        match &el.kind {
            ElementKind::Overlay { props, children } => {
                if let Some(o) = old {
                    self.unmount(o);
                }
                if props.open {
                    pending.push_back(PendingOverlay {
                        key: el.key.clone(),
                        node_ref: el.node_ref.clone(),
                        props,
                        children,
                        default_wrap,
                    });
                }
                None
            }
            ElementKind::View { props, children } => {
                Some(self.reconcile_view(old, el, props, children, pending, default_wrap))
            }
            ElementKind::Text(tp) => Some(self.reconcile_text(old, el, tp, default_wrap)),
            ElementKind::Image(props) => Some(self.reconcile_image(old, el, props)),
            ElementKind::Input(props) => Some(self.reconcile_input(old, el, props)),
            ElementKind::Button { props, child } => {
                Some(self.reconcile_button(old, el, props, child, pending))
            }
            ElementKind::Scroll { props, children } => {
                Some(self.reconcile_scroll(old, el, props, children, pending, default_wrap))
            }
        }
    }

    fn reconcile_view<'a>(
        &mut self,
        old: Option<MountedNode>,
        el: &'a Element,
        props: &ViewProps,
        children: &'a [Element],
        pending: &mut VecDeque<PendingOverlay<'a>>,
        default_wrap: bool,
    ) -> MountedNode {
        let style = view_style(props, self.scale);
        let (node, old_children, old_ref) = match old {
            Some(m) if m.tag == Tag::View => {
                if self.tree.node(m.node).style != style {
                    self.tree.update_style(m.node, style);
                }
                (m.node, m.children, m.node_ref)
            }
            Some(m) => {
                self.unmount(m);
                (self.tree.create(style), Vec::new(), None)
            }
            None => (self.tree.create(style), Vec::new(), None),
        };
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);
        if let Some(role) = props.window_role {
            self.window_roles.insert(node, role);
        }
        let new_children = self.reconcile_children(old_children, children, pending, default_wrap);
        let ids: Vec<NodeId> = new_children.iter().map(|c| c.node).collect();
        self.tree.set_children(node, &ids);
        MountedNode {
            node,
            tag: Tag::View,
            key: el.key.clone(),
            node_ref,
            children: new_children,
        }
    }

    fn reconcile_text(
        &mut self,
        old: Option<MountedNode>,
        el: &Element,
        tp: &TextProps,
        default_wrap: bool,
    ) -> MountedNode {
        let ts = tp.text_style(self.scale, default_wrap);
        let base = Style::default();
        let (node, old_ref) = match old {
            Some(m) if m.tag == Tag::Text => {
                let (style_changed, text_changed) = {
                    let n = self.tree.node(m.node);
                    (
                        n.style != base,
                        match &n.text {
                            Some(t) => t.text != tp.content || t.style != ts,
                            None => true,
                        },
                    )
                };
                if style_changed {
                    self.tree.update_style(m.node, base);
                }
                if text_changed {
                    self.tree.set_text_node(m.node, &tp.content, ts);
                }
                (m.node, m.node_ref)
            }
            Some(m) => {
                self.unmount(m);
                (self.tree.create_text(base, &tp.content, ts), None)
            }
            None => (self.tree.create_text(base, &tp.content, ts), None),
        };
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);
        MountedNode {
            node,
            tag: Tag::Text,
            key: el.key.clone(),
            node_ref,
            children: Vec::new(),
        }
    }

    fn reconcile_image(
        &mut self,
        old: Option<MountedNode>,
        el: &Element,
        props: &ImageProps,
    ) -> MountedNode {
        let style = image_style(props, self.scale);
        let (node, old_ref) = match old {
            Some(m) if m.tag == Tag::Image => {
                if self.tree.node(m.node).style != style {
                    self.tree.update_style(m.node, style);
                }
                let changed = match &self.tree.node(m.node).image {
                    Some(img) => img.src != props.src || img.fit != props.fit,
                    None => true,
                };
                if changed {
                    self.tree.set_image_node(m.node, &props.src, props.fit);
                }
                (m.node, m.node_ref)
            }
            Some(m) => {
                self.unmount(m);
                (self.tree.create_image(style, &props.src, props.fit), None)
            }
            None => (self.tree.create_image(style, &props.src, props.fit), None),
        };
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);
        MountedNode {
            node,
            tag: Tag::Image,
            key: el.key.clone(),
            node_ref,
            children: Vec::new(),
        }
    }

    fn reconcile_input(
        &mut self,
        old: Option<MountedNode>,
        el: &Element,
        props: &InputProps,
    ) -> MountedNode {
        let (node, old_ref) = match old {
            Some(m) if m.tag == Tag::Input => (m.node, m.node_ref),
            Some(m) => {
                self.unmount(m);
                (self.tree.create(input_style(props, false, false, self.scale)), None)
            }
            None => (self.tree.create(input_style(props, false, false, self.scale)), None),
        };
        let hovered = self.hovered == Some(node);
        let focused = self.focus.focused() == Some(node);
        let style = input_style(props, hovered, focused, self.scale);
        if self.tree.node(node).style != style {
            self.tree.update_style(node, style);
        }
        let state = self
            .inputs
            .entry(node)
            .or_insert_with(|| InputState::new(props.clone()));
        let external_changed = state.props.value != props.value;
        state.props = props.clone();
        state.edit.multiline = props.wrap;
        if external_changed && state.edit.text != props.value {
            state.edit.set_text_external(props.value.clone());
        }
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);
        MountedNode {
            node,
            tag: Tag::Input,
            key: el.key.clone(),
            node_ref,
            children: Vec::new(),
        }
    }

    fn reconcile_button<'a>(
        &mut self,
        old: Option<MountedNode>,
        el: &'a Element,
        props: &ButtonProps,
        child: &'a Element,
        pending: &mut VecDeque<PendingOverlay<'a>>,
    ) -> MountedNode {
        let (node, old_children, old_ref) = match old {
            Some(m) if m.tag == Tag::Button => (m.node, m.children, m.node_ref),
            Some(m) => {
                self.unmount(m);
                (self.tree.create(Style::default()), Vec::new(), None)
            }
            None => (self.tree.create(Style::default()), Vec::new(), None),
        };
        let hovered = self.hovered == Some(node);
        let pressed = self.pressed == Some(node);
        let focused = self.focus.focused() == Some(node);
        let ring = focused && self.focus.ring();
        let style = button_style(props, hovered, pressed, focused, ring, self.scale);
        if self.tree.node(node).style != style {
            self.tree.update_style(node, style);
        }
        self.buttons.insert(node, props.clone());
        if let Some(role) = props.window_role {
            self.window_roles.insert(node, role);
        }
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);
        let new_children =
            self.reconcile_children(old_children, std::slice::from_ref(child), pending, false);
        let ids: Vec<NodeId> = new_children.iter().map(|c| c.node).collect();
        self.tree.set_children(node, &ids);
        MountedNode {
            node,
            tag: Tag::Button,
            key: el.key.clone(),
            node_ref,
            children: new_children,
        }
    }

    fn reconcile_scroll<'a>(
        &mut self,
        old: Option<MountedNode>,
        el: &'a Element,
        props: &ScrollProps,
        children: &'a [Element],
        pending: &mut VecDeque<PendingOverlay<'a>>,
        default_wrap: bool,
    ) -> MountedNode {
        let outer_style = scroll_outer_style(props, self.scale);
        let content_style = scroll_content_style(props, self.scale);
        let (node, old_children, old_ref) = match old {
            Some(m) if m.tag == Tag::Scroll => {
                if self.tree.node(m.node).style != outer_style {
                    self.tree.update_style(m.node, outer_style);
                }
                (m.node, m.children, m.node_ref)
            }
            Some(m) => {
                self.unmount(m);
                (self.tree.create(outer_style), Vec::new(), None)
            }
            None => (self.tree.create(outer_style), Vec::new(), None),
        };
        self.tree.set_scrollable(node, true);
        self.scrolls.insert(node);
        if let Some(cb) = &props.on_scroll {
            self.scroll_callbacks.insert(node, cb.clone());
        } else {
            self.scroll_callbacks.remove(&node);
        }
        let node_ref = self.bind_ref(old_ref, el.node_ref.as_ref(), node);

        let (content_node, old_inner) = match old_children.into_iter().next() {
            Some(c) if c.tag == Tag::ScrollContent => {
                if self.tree.node(c.node).style != content_style {
                    self.tree.update_style(c.node, content_style);
                }
                if let Some(r) = &c.node_ref {
                    r.set(None);
                }
                (c.node, c.children)
            }
            Some(c) => {
                self.unmount(c);
                (self.tree.create(content_style), Vec::new())
            }
            None => (self.tree.create(content_style), Vec::new()),
        };
        let inner = self.reconcile_children(old_inner, children, pending, default_wrap);
        let ids: Vec<NodeId> = inner.iter().map(|c| c.node).collect();
        self.tree.set_children(content_node, &ids);
        self.tree.set_children(node, &[content_node]);
        let content_mounted = MountedNode {
            node: content_node,
            tag: Tag::ScrollContent,
            key: None,
            node_ref: None,
            children: inner,
        };
        MountedNode {
            node,
            tag: Tag::Scroll,
            key: el.key.clone(),
            node_ref,
            children: vec![content_mounted],
        }
    }

    fn reconcile_overlay<'a>(
        &mut self,
        old: Option<MountedNode>,
        key: Option<String>,
        spec_ref: Option<NodeRef>,
        props: &OverlayProps,
        children: &'a [Element],
        default_wrap: bool,
        pending: &mut VecDeque<PendingOverlay<'a>>,
    ) -> MountedNode {
        let style = overlay_style(props, self.scale);
        let (node, old_children, old_ref) = match old {
            Some(m) if m.tag == Tag::Overlay => {
                if self.tree.node(m.node).style != style {
                    self.tree.update_style(m.node, style);
                }
                (m.node, m.children, m.node_ref)
            }
            Some(m) => {
                self.unmount(m);
                (self.tree.create(style), Vec::new(), None)
            }
            None => (self.tree.create(style), Vec::new(), None),
        };
        self.overlay_meta.insert(
            node,
            OverlayMeta {
                anchor: props.anchor.clone(),
                placement: props.placement,
                offset: props.offset,
                on_dismiss: props.on_dismiss.clone(),
            },
        );
        let node_ref = self.bind_ref(old_ref, spec_ref.as_ref(), node);
        let new_children = self.reconcile_children(old_children, children, pending, default_wrap);
        let ids: Vec<NodeId> = new_children.iter().map(|c| c.node).collect();
        self.tree.set_children(node, &ids);
        MountedNode {
            node,
            tag: Tag::Overlay,
            key,
            node_ref,
            children: new_children,
        }
    }

    fn reconcile_children<'a>(
        &mut self,
        old_children: Vec<MountedNode>,
        els: &'a [Element],
        pending: &mut VecDeque<PendingOverlay<'a>>,
        default_wrap: bool,
    ) -> Vec<MountedNode> {
        let mut old_slots: Vec<Option<MountedNode>> = old_children.into_iter().map(Some).collect();
        let mut result = Vec::new();
        for el in els {
            if matches!(el.kind, ElementKind::Overlay { .. }) {
                let _ = self.reconcile_node(None, el, pending, default_wrap);
                continue;
            }
            let tag = tag_of(&el.kind);
            let idx = match &el.key {
                Some(k) => old_slots.iter().position(|s| {
                    s.as_ref()
                        .is_some_and(|m| m.key.as_deref() == Some(k.as_str()) && m.tag == tag)
                }),
                None => old_slots
                    .iter()
                    .position(|s| s.as_ref().is_some_and(|m| m.key.is_none() && m.tag == tag)),
            };
            let old = idx.and_then(|i| old_slots[i].take());
            if let Some(m) = self.reconcile_node(old, el, pending, default_wrap) {
                result.push(m);
            }
        }
        for slot in old_slots.into_iter().flatten() {
            self.unmount(slot);
        }
        result
    }

    fn bind_ref(&mut self, old: Option<NodeRef>, new: Option<&NodeRef>, node: NodeId) -> Option<NodeRef> {
        if let Some(o) = &old {
            let same = new.is_some_and(|n| o.ptr_eq(n));
            if !same {
                o.set(None);
            }
        }
        if let Some(n) = new {
            n.set(Some(node));
            Some(n.clone())
        } else {
            None
        }
    }

    pub(crate) fn unmount(&mut self, m: MountedNode) {
        let MountedNode {
            node,
            node_ref,
            children,
            ..
        } = m;
        for c in children {
            self.unmount(c);
        }
        if let Some(r) = node_ref {
            r.set(None);
        }
        self.buttons.remove(&node);
        self.window_roles.remove(&node);
        self.inputs.remove(&node);
        if self.drag_input == Some(node) {
            self.drag_input = None;
        }
        self.scrolls.remove(&node);
        self.scroll_callbacks.remove(&node);
        self.overlay_meta.remove(&node);
        if self.hovered == Some(node) {
            self.hovered = None;
        }
        if self.pressed == Some(node) {
            self.pressed = None;
        }
        self.focus.forget(node);
        self.tree.remove(node);
    }
}

impl crate::focus::FocusManager {
    pub(crate) fn forget(&mut self, node: NodeId) {
        if self.focused() == Some(node) {
            self.blur();
        }
    }
}

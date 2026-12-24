use accesskit::{
    Action, ActionData, ActionRequest, Node as A11yNode, NodeId as A11yId, Rect, Role, TreeInfo,
    TreeId, TreeUpdate,
};
use dui4_core::NodeId;

use crate::reconcile::{MountedNode, Tag};
use crate::runtime::Runtime;

const ROOT_ID: A11yId = A11yId(0);

fn a11y_id(node: NodeId) -> A11yId {
    A11yId(node.0 as u64 + 1)
}

fn core_id(id: A11yId) -> Option<NodeId> {
    (id.0 > 0).then(|| NodeId((id.0 - 1) as usize))
}

fn bounds_of(l: dui4_core::LayoutBox) -> Rect {
    Rect {
        x0: l.x as f64,
        y0: l.y as f64,
        x1: (l.x + l.w) as f64,
        y1: (l.y + l.h) as f64,
    }
}

fn first_text(m: &MountedNode, tree: &dui4_core::Tree) -> Option<String> {
    if m.tag == Tag::Text {
        return tree.node(m.node).text.as_ref().map(|t| t.text.clone());
    }
    m.children.iter().find_map(|c| first_text(c, tree))
}

impl Runtime {
    /// Map the current node tree into a full AccessKit tree update (physical pixel coordinates).
    pub(crate) fn a11y_tree(&mut self) -> TreeUpdate {
        self.sync();
        let mut nodes: Vec<(A11yId, A11yNode)> = Vec::new();
        let mut root = A11yNode::new(Role::Window);
        root.set_label(self.window_title.clone());
        let mut root_children = Vec::new();
        if let Some(m) = &self.mounted {
            if let Some(id) = self.a11y_node(m, &mut nodes) {
                root_children.push(id);
            }
        }
        for m in &self.overlays {
            if let Some(id) = self.a11y_node(m, &mut nodes) {
                root_children.push(id);
            }
        }
        root.set_children(root_children);
        nodes.push((ROOT_ID, root));
        let focus = self.focus.focused().map(a11y_id).unwrap_or(ROOT_ID);
        TreeUpdate {
            nodes,
            tree: Some(TreeInfo::new(ROOT_ID)),
            tree_id: TreeId::ROOT,
            focus,
        }
    }

    fn a11y_node(
        &self,
        m: &MountedNode,
        out: &mut Vec<(A11yId, A11yNode)>,
    ) -> Option<A11yId> {
        let tree_node = self.tree.node(m.node);
        let l = tree_node.layout;
        let mut node = match m.tag {
            Tag::View | Tag::Scroll | Tag::ScrollContent => A11yNode::new(Role::GenericContainer),
            Tag::Overlay => A11yNode::new(Role::Group),
            Tag::Text => {
                let mut n = A11yNode::new(Role::Label);
                if let Some(t) = &tree_node.text {
                    n.set_value(t.text.clone());
                }
                n
            }
            Tag::Image => {
                let mut n = A11yNode::new(Role::Image);
                if let Some(img) = &tree_node.image {
                    let label = std::path::Path::new(&img.src)
                        .file_name()
                        .and_then(|s| s.to_str())
                        .unwrap_or(&img.src);
                    n.set_label(label.to_string());
                }
                n
            }
            Tag::Button => {
                let mut n = A11yNode::new(Role::Button);
                if let Some(label) = first_text(m, &self.tree) {
                    n.set_label(label);
                }
                n.add_action(Action::Click);
                n.add_action(Action::Focus);
                n.add_action(Action::Blur);
                n
            }
            Tag::Input => {
                let mut n = A11yNode::new(Role::TextInput);
                if let Some(state) = self.inputs.get(&m.node) {
                    n.set_value(state.edit.text.clone());
                    if !state.props.placeholder.is_empty() {
                        n.set_label(state.props.placeholder.clone());
                        n.set_placeholder(state.props.placeholder.clone());
                    }
                }
                n.add_action(Action::SetValue);
                n.add_action(Action::Focus);
                n.add_action(Action::Blur);
                n
            }
        };
        node.set_bounds(bounds_of(l));

        let mut child_ids = Vec::new();
        if matches!(
            m.tag,
            Tag::View | Tag::Scroll | Tag::ScrollContent | Tag::Overlay
        ) {
            for c in &m.children {
                if let Some(id) = self.a11y_node(c, out) {
                    child_ids.push(id);
                }
            }
            if !child_ids.is_empty() {
                node.set_children(child_ids);
            }
        }

        let id = a11y_id(m.node);
        out.push((id, node));
        Some(id)
    }

    /// Handle an action request from assistive technology (AccessKit); returns whether state changed.
    pub(crate) fn handle_a11y_action(&mut self, request: ActionRequest) -> bool {
        self.sync();
        let Some(target) = core_id(request.target_node) else {
            return false;
        };
        if self.tree.try_node(target).is_none() {
            return false;
        }
        match request.action {
            Action::Click => {
                let cb = self.buttons.get(&target).and_then(|b| b.on_press.clone());
                if let Some(cb) = cb {
                    cb.call(());
                    self.mark_dirty();
                    true
                } else {
                    false
                }
            }
            Action::Focus => {
                if self.focus.can_focus(target) && self.focus.focus(target) {
                    self.mark_dirty();
                    true
                } else {
                    false
                }
            }
            Action::Blur => {
                if self.focus.focused() == Some(target) {
                    self.focus.blur();
                    self.mark_dirty();
                    true
                } else {
                    false
                }
            }
            Action::SetValue | Action::ReplaceSelectedText => {
                let Some(ActionData::Value(text)) = request.data else {
                    return false;
                };
                if !self.inputs.contains_key(&target) {
                    return false;
                }
                let replace = request.action == Action::SetValue;
                let cb = self.inputs.get(&target).and_then(|s| s.props.on_change.clone());
                let changed = {
                    let Some(state) = self.inputs.get_mut(&target) else {
                        return false;
                    };
                    if replace {
                        let changed = state.edit.text != text.as_ref();
                        state.edit.set_text_external(text.to_string());
                        changed
                    } else {
                        state.edit.insert(&text)
                    }
                };
                if changed {
                    let value = self
                        .inputs
                        .get(&target)
                        .map(|s| s.edit.text.clone())
                        .unwrap_or_default();
                    if let Some(cb) = cb {
                        cb.call(value);
                    }
                    self.mark_dirty();
                }
                changed
            }
            _ => false,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    use crate::element::{button, input, text, view, ButtonProps, InputProps, ViewProps};
    use crate::runtime::{Key, Modifiers};
    use dui4_layout::Edges;

    fn node_by_role(update: &TreeUpdate, role: Role) -> Option<(A11yId, &A11yNode)> {
        update
            .nodes
            .iter()
            .find(|(_, n)| n.role() == role)
            .map(|(id, n)| (*id, n))
    }

    fn req(action: Action, target_node: A11yId, data: Option<ActionData>) -> ActionRequest {
        ActionRequest {
            action,
            target_tree: TreeId::ROOT,
            target_node,
            data,
        }
    }

    #[test]
    fn exposes_roles_and_handles_actions() {
        let clicks = Rc::new(RefCell::new(0usize));
        let changed = Rc::new(RefCell::new("abc".to_string()));
        let c0 = clicks.clone();
        let ch0 = changed.clone();
        let mut runtime = Runtime::new(move || {
            let c = c0.clone();
            let ch = ch0.clone();
            let value = ch0.borrow().clone();
            view(
                ViewProps::column().padding(Edges::all(10.0)),
                vec![
                    text("Hello", 15.0, [255, 255, 255, 255]),
                    button(
                        ButtonProps::default().on_press(move || *c.borrow_mut() += 1),
                        text("OK", 16.0, [255, 255, 255, 255]),
                    ),
                    input(
                        InputProps::default()
                            .value(value)
                            .placeholder("type")
                            .on_change(move |v| *ch.borrow_mut() = v),
                    ),
                ],
            )
        });
        runtime.set_viewport([400.0, 300.0]);
        runtime.sync();
        let update = runtime.a11y_tree();

        let root = &update.nodes.iter().find(|(id, _)| *id == ROOT_ID).unwrap().1;
        assert_eq!(root.role(), Role::Window);
        assert_eq!(root.label(), Some("dui4"));
        assert_eq!(update.focus, ROOT_ID);

        let label = node_by_role(&update, Role::Label).expect("label");
        assert_eq!(label.1.value(), Some("Hello"));
        let (btn_id, btn) = node_by_role(&update, Role::Button).expect("button");
        assert_eq!(btn.label(), Some("OK"));
        assert!(btn.supports_action(Action::Click));
        assert!(btn.bounds().is_some());
        let (inp_id, inp) = node_by_role(&update, Role::TextInput).expect("input");
        assert_eq!(inp.value(), Some("abc"));
        assert_eq!(inp.label(), Some("type"));
        assert_eq!(inp.placeholder(), Some("type"));
        assert!(inp.supports_action(Action::SetValue));

        assert!(runtime.handle_a11y_action(req(Action::Click, btn_id, None)));
        assert_eq!(*clicks.borrow(), 1);

        assert!(runtime.handle_a11y_action(req(
            Action::SetValue,
            inp_id,
            Some(ActionData::Value("xyz".into()))
        )));
        assert_eq!(*changed.borrow(), "xyz");        assert!(runtime.handle_a11y_action(req(Action::Focus, inp_id, None)));
        let update = runtime.a11y_tree();
        assert_eq!(update.focus, inp_id);
        let (_, inp) = node_by_role(&update, Role::TextInput).unwrap();
        assert_eq!(inp.value(), Some("xyz"));
        assert!(runtime.handle_a11y_action(req(Action::Blur, inp_id, None)));
        assert_eq!(runtime.a11y_tree().focus, ROOT_ID);
    }

    #[test]
    fn f12_toggles_devtools() {
        let mut runtime = Runtime::new(|| {
            view(
                ViewProps::column(),
                vec![text("Hi", 15.0, [255, 255, 255, 255])],
            )
        });
        runtime.set_viewport([200.0, 120.0]);
        runtime.sync();
        assert!(!runtime.devtools_open());
        assert!(runtime.stats().nodes >= 2);
        runtime.key_down(Key::F12, Modifiers::default());
        assert!(runtime.devtools_open());
        runtime.key_down(Key::F12, Modifiers::default());
        assert!(!runtime.devtools_open());
    }
}

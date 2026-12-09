package com.dbdraw.sample;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * 命名边界 *&#47; &lt;T&gt; &amp;
 * &#64;param 不是标签
 */
@Entity
@Table(name = "naming_edges")
public class NamingEdges {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id", nullable = false)
    private Integer id;

    public Integer getId() {
        return id;
    }

    public void setId(Integer id) {
        this.id = id;
    }

    /**
     * 关键字 *&#47; &lt;T&gt; &amp;
     */
    @Column(name = "class", nullable = true, length = 20)
    private String class_;

    public String getClass_() {
        return class_;
    }

    public void setClass_(String class_) {
        this.class_ = class_;
    }

    @Column(name = "2fa", nullable = false)
    private Boolean _2fa;

    public Boolean get_2fa() {
        return _2fa;
    }

    public void set_2fa(Boolean _2fa) {
        this._2fa = _2fa;
    }

    @Column(name = "getClass", nullable = true, length = 64)
    private String getClass_;

    public String getGetClass_() {
        return getClass_;
    }

    public void setGetClass_(String getClass_) {
        this.getClass_ = getClass_;
    }

    @Column(name = "serialVersionUID", nullable = true)
    private Long serialVersionUID_;

    public Long getSerialVersionUID_() {
        return serialVersionUID_;
    }

    public void setSerialVersionUID_(Long serialVersionUID_) {
        this.serialVersionUID_ = serialVersionUID_;
    }

    @Column(name = "user_id", nullable = true)
    private Integer userId;

    public Integer getUserId() {
        return userId;
    }

    public void setUserId(Integer userId) {
        this.userId = userId;
    }

    @Column(name = "订单", nullable = true, length = 10)
    private String field;

    public String getField() {
        return field;
    }

    public void setField(String field) {
        this.field = field;
    }

    @Column(name = "record", nullable = true, length = 5)
    private String record_;

    public String getRecord_() {
        return record_;
    }

    public void setRecord_(String record_) {
        this.record_ = record_;
    }
}
